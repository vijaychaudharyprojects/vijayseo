import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit } from '../../../lib/cache/kv-cache';
import { resolveEffectiveLanguage } from '../../../lib/config/defaults';
import { recordResearchActivity } from '../../../lib/db/d1';
import { resolveProviderCredential } from '../../../lib/providers/config-store';
import { inspectWebsite } from '../../../lib/providers/http-inspector';
import { classifyKeywordIntent } from '../../../lib/seo/scoring';
import { sanitizeAndValidateUrl } from '../../../lib/security/url-guard';

export const prerender = false;

const SerpRequestSchema = z.object({
  keyword: z.string().trim().min(1, 'Enter a keyword').max(200),
  country: z.string().default('IN'),
  language: z.string().default('auto'),
  device: z.enum(['desktop', 'mobile']).default('desktop'),
  searchEngine: z.string().default('google.co.in'),
  manualUrls: z.array(z.string().trim().min(1)).max(10).optional(),
});

export interface SerpEntry {
  position: number;
  url: string;
  domain: string;
  title: string;
  snippet: string;
  pageType: string;
  wordCount?: number;
  https?: boolean;
  hasSchema?: boolean;
  source: string;
}

export interface SerpDifficultySummary {
  serpKd: number;
  label: 'Very Easy' | 'Easy' | 'Medium' | 'Hard';
  megaAuthorityCount: number;
  weakSpotsCount: number;
  exactTitleMatchCount: number;
  avgWordCount: number | null;
  verdict: string;
}

export interface SerpApiResponse {
  keyword: string;
  country: string;
  language: string;
  device: string;
  intent: string;
  mode: 'serp_api' | 'manual_url_inspection' | 'unconfigured';
  serpApiConfigured: boolean;
  statusMessage: string;
  results: SerpEntry[];
  serpDifficultySummary: SerpDifficultySummary | null;
  serpFeatures: {
    featuredSnippet: string | null;
    peopleAlsoAsk: string[];
    localResultsPresent: boolean;
    videoResultsPresent: boolean;
  };
  analyzedAt: string;
}

const MEGA_AUTHORITY_DOMAINS = [
  'adobe.com',
  'canva.com',
  'ilovepdf.com',
  'smallpdf.com',
  'convertio.co',
  'cloudconvert.com',
  'freeconvert.com',
  'wikipedia.org',
  'youtube.com',
  'microsoft.com',
  'google.com',
  'apple.com',
  'github.com',
  'amazon.',
  'forbes.com',
  'hubspot.com',
  'shopify.com',
  'nerdwallet.com',
  'investopedia.com',
  'zapier.com',
  'mozilla.org',
  'w3schools.com',
];

function classifyPageType(url: string, title: string): string {
  const lower = `${url} ${title}`.toLowerCase();
  if (/reddit\.com|quora\.com|stackoverflow\.com|community|forum/.test(lower)) return 'Forum / Q&A';
  if (/youtube\.com|vimeo\.com|video/.test(lower)) return 'Video';
  if (/\b(converter|calculator|generator|tool|compress|resize|editor)\b/.test(lower)) return 'Interactive Tool';
  if (/\b(best|top \d|review|comparison|vs|guide|how to|tutorial)\b/.test(lower)) return 'Editorial / Guide';
  if (/\b(pricing|plans|software|platform|buy|shop|store|product)\b/.test(lower)) return 'Commercial / Product';
  if (/\b(directory|list|crunchbase|g2\.com|capterra|justdial|indiamart)\b/.test(lower)) return 'Directory / Aggregator';
  return 'Webpage';
}

function computeSerpDifficultySummary(
  keyword: string,
  entries: SerpEntry[],
): SerpDifficultySummary | null {
  if (entries.length === 0) return null;

  const kwTokens = keyword
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  let megaAuthorityCount = 0;
  let weakSpotsCount = 0;
  let exactTitleMatchCount = 0;
  const wordCounts: number[] = [];

  for (const entry of entries) {
    const dom = entry.domain.toLowerCase();
    const titleLower = entry.title.toLowerCase();
    if (MEGA_AUTHORITY_DOMAINS.some((m) => dom.includes(m))) {
      megaAuthorityCount += 1;
    }
    const isForum = entry.pageType === 'Forum / Q&A';
    const isThin = typeof entry.wordCount === 'number' && entry.wordCount > 0 && entry.wordCount < 450;
    if (isForum || isThin || entry.https === false) {
      weakSpotsCount += 1;
    }
    if (kwTokens.length > 0 && kwTokens.every((t) => titleLower.includes(t))) {
      exactTitleMatchCount += 1;
    }
    if (typeof entry.wordCount === 'number' && entry.wordCount > 0) {
      wordCounts.push(entry.wordCount);
    }
  }

  const avgWordCount =
    wordCounts.length > 0
      ? Math.round(wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length)
      : null;

  const ratioMega = megaAuthorityCount / entries.length;
  const ratioWeak = weakSpotsCount / entries.length;
  const ratioExact = exactTitleMatchCount / entries.length;

  const rawKd = Math.round(
    36 + ratioMega * 42 + ratioExact * 20 - ratioWeak * 28,
  );
  const serpKd = Math.max(8, Math.min(96, rawKd));
  const label: SerpDifficultySummary['label'] =
    serpKd <= 24 ? 'Very Easy' : serpKd <= 44 ? 'Easy' : serpKd <= 69 ? 'Medium' : 'Hard';

  const verdict =
    weakSpotsCount >= 2
      ? `${weakSpotsCount} weak/forum/thin result(s) detected in top ${entries.length} — strong opening for a focused, fast page.`
      : megaAuthorityCount >= 4
        ? `${megaAuthorityCount} mega-authority domains hold top spots — target specific long-tail modifiers or outperform on UX speed.`
        : `Moderate SERP mix across ${entries.length} inspected results (${exactTitleMatchCount} exact title matches).`;

  return {
    serpKd,
    label,
    megaAuthorityCount,
    weakSpotsCount,
    exactTitleMatchCount,
    avgWordCount,
    verdict,
  };
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = SerpRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid SERP request' },
      { status: 400 },
    );
  }

  const rl = await checkRateLimit(env.CACHE, 'serp-analyze', 50, 300);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit reached.' }, { status: 429 });
  }

  const { keyword, country, language, device, searchEngine, manualUrls } = parsed.data;
  const effectiveLang = resolveEffectiveLanguage(country, language);
  const { intent } = classifyKeywordIntent(keyword);
  const serpCred = await resolveProviderCredential(env.DB, 'serp-api');
  const nowIso = new Date().toISOString();

  // Mode 1: Manual SERP URL Inspection (SSRF-safe live HTML inspection of user-provided ranking URLs)
  if (manualUrls && manualUrls.length > 0) {
    const validTargets: string[] = [];
    for (const raw of manualUrls) {
      const check = sanitizeAndValidateUrl(raw);
      if (check.ok) validTargets.push(check.target.url);
    }

    if (validTargets.length === 0) {
      return Response.json(
        { error: 'None of the provided SERP URLs passed SSRF/public URL validation.' },
        { status: 400 },
      );
    }

    const inspected = await Promise.all(
      validTargets.map((u) => inspectWebsite(u, { includeRobotsAndSitemap: false })),
    );

    const results: SerpEntry[] = inspected.map((p, idx) => ({
      position: idx + 1,
      url: p.finalUrl || validTargets[idx],
      domain: p.hostname || new URL(validTargets[idx]).hostname,
      title: p.title ?? '(Title missing or blocked)',
      snippet: p.metaDescription ?? p.headings.h1[0] ?? 'No meta description found',
      pageType: classifyPageType(p.finalUrl || validTargets[idx], p.title ?? ''),
      wordCount: p.wordCount,
      https: p.httpsEnabled,
      hasSchema: p.structuredDataTypes.length > 0,
      source: 'Manual SERP URL Live Inspection',
    }));

    const serpDifficultySummary = computeSerpDifficultySummary(keyword, results);

    await recordResearchActivity(env.DB, {
      toolType: 'keyword',
      target: keyword,
      toolHref: `/serp?q=${encodeURIComponent(keyword)}`,
      summaryText: `Inspected ${results.length} SERP URLs · SERP KD ${serpDifficultySummary?.serpKd ?? 'N/A'}`,
      dataOrigin: 'public_observable',
      confidence: 'high',
      source: 'Manual SERP URL Inspection',
    });

    return Response.json({
      keyword,
      country,
      language: effectiveLang,
      device,
      intent,
      mode: 'manual_url_inspection',
      serpApiConfigured: Boolean(serpCred.apiKey),
      statusMessage: `Inspected ${results.length} manually imported SERP URLs live without scraping Google Search.`,
      results,
      serpDifficultySummary,
      serpFeatures: {
        featuredSnippet: null,
        peopleAlsoAsk: [],
        localResultsPresent: false,
        videoResultsPresent: results.some((r) => r.pageType === 'Video'),
      },
      analyzedAt: nowIso,
    } satisfies SerpApiResponse);
  }

  // Mode 2: Configured Legitimate SERP API (e.g. Serper.dev compatible)
  if (serpCred.apiKey) {
    const endpoint = serpCred.endpointUrl || 'https://google.serper.dev/search';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          'X-API-KEY': serpCred.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: keyword,
          gl: country.toLowerCase(),
          hl: effectiveLang,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          organic?: Array<{ link?: string; title?: string; snippet?: string; position?: number }>;
          answerBox?: { snippet?: string; answer?: string };
          peopleAlsoAsk?: Array<{ question?: string }>;
          places?: unknown[];
          videos?: unknown[];
        };
        const results: SerpEntry[] = (json.organic ?? []).slice(0, 10).map((item, idx) => {
          const link = item.link ?? '';
          let dom = '';
          try {
            dom = new URL(link).hostname;
          } catch {
            dom = '';
          }
          return {
            position: item.position ?? idx + 1,
            url: link,
            domain: dom,
            title: item.title ?? '',
            snippet: item.snippet ?? '',
            pageType: classifyPageType(link, item.title ?? ''),
            source: `SERP API (${new URL(endpoint).hostname})`,
          };
        });

        const serpDifficultySummary = computeSerpDifficultySummary(keyword, results);

        await recordResearchActivity(env.DB, {
          toolType: 'keyword',
          target: keyword,
          toolHref: `/serp?q=${encodeURIComponent(keyword)}`,
          summaryText: `${results.length} live SERP results (${country}/${effectiveLang}) · KD ${serpDifficultySummary?.serpKd ?? 'N/A'}`,
          dataOrigin: 'actual_provider',
          confidence: 'high',
          source: new URL(endpoint).hostname,
        });

        return Response.json({
          keyword,
          country,
          language: effectiveLang,
          device,
          intent,
          mode: 'serp_api',
          serpApiConfigured: true,
          statusMessage: `Live SERP results fetched from configured provider (${new URL(endpoint).hostname}) for ${searchEngine} (${effectiveLang}).`,
          results,
          serpDifficultySummary,
          serpFeatures: {
            featuredSnippet: json.answerBox?.snippet ?? json.answerBox?.answer ?? null,
            peopleAlsoAsk: (json.peopleAlsoAsk ?? [])
              .map((p) => p.question)
              .filter((q): q is string => Boolean(q)),
            localResultsPresent: Array.isArray(json.places) && json.places.length > 0,
            videoResultsPresent: Array.isArray(json.videos) && json.videos.length > 0,
          },
          analyzedAt: nowIso,
        } satisfies SerpApiResponse);
      }
      await res.body?.cancel().catch(() => {});
    } catch {
      // Fall through to honest status message
    }
  }

  // Mode 3: Unconfigured (no aggressive Google scraping or CAPTCHA bypass)
  return Response.json({
    keyword,
    country,
    language: effectiveLang,
    device,
    intent,
    mode: 'unconfigured',
    serpApiConfigured: false,
    statusMessage:
      'No SERP API key is configured. VijaySEO does not scrape Google Search or bypass CAPTCHAs. Add a SERP API key (e.g., Serper) in API Settings OR paste up to 10 SERP URLs below to inspect ranking pages live and compute SERP-verified KD.',
    results: [],
    serpDifficultySummary: null,
    serpFeatures: {
      featuredSnippet: null,
      peopleAlsoAsk: [],
      localResultsPresent: false,
      videoResultsPresent: false,
    },
    analyzedAt: nowIso,
  } satisfies SerpApiResponse);
};
