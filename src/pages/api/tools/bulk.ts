import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit } from '../../../lib/cache/kv-cache';
import { recordResearchActivity } from '../../../lib/db/d1';
import { lookupDnsRecords } from '../../../lib/providers/dns';
import { inspectWebsite } from '../../../lib/providers/http-inspector';
import { lookupRdapDomain } from '../../../lib/providers/rdap';
import { detectTechnologies } from '../../../lib/providers/tech-detector';
import {
  calculateOpportunityScore,
  classifyKeywordIntent,
  estimatePreliminaryDifficulty,
  matchMonetizationNiche,
} from '../../../lib/seo/scoring';
import { safeFetchWithRedirects } from '../../../lib/security/safe-fetch';
import { extractDomainOnly, sanitizeAndValidateUrl } from '../../../lib/security/url-guard';

export const prerender = false;

const BulkRequestSchema = z.object({
  tool: z.enum([
    'domain_age',
    'http_status',
    'redirects',
    'tech_stack',
    'seo_meta',
    'broken_links',
    'keywords',
  ]),
  items: z.array(z.string().trim().min(1)).min(1).max(25),
  country: z.string().trim().min(2).max(4).optional(),
  currency: z.string().trim().min(3).max(5).optional(),
});

export interface BulkRowResult {
  input: string;
  ok: boolean;
  statusCode?: number;
  summary: string;
  details: Record<string, string | number | boolean | null>;
  error?: string;
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = BulkRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Provide 1 to 25 items.' },
      { status: 400 },
    );
  }

  const rl = await checkRateLimit(env.CACHE, 'bulk-runner', 40, 300);
  if (!rl.allowed) {
    return Response.json(
      { error: 'Bulk rate limit reached. Please wait a minute before starting another batch.' },
      { status: 429 },
    );
  }

  const { tool, items, country = 'IN', currency = 'INR' } = parsed.data;
  const results: BulkRowResult[] = new Array(items.length);
  const concurrency = 3;
  let index = 0;

  async function processOne(raw: string): Promise<BulkRowResult> {
    if (tool === 'keywords') {
      const { intent, category, commercialIntentScore } = classifyKeywordIntent(raw);
      const diff = estimatePreliminaryDifficulty(raw, null, { countryCode: country });
      const niche = matchMonetizationNiche(raw, currency, country);
      const opp = calculateOpportunityScore({
        keyword: raw,
        searchVolume: null,
        cpc: niche.indicativeCpc,
        currency,
        countryCode: country,
        seoDifficulty: diff.difficulty,
        isDifficultyPreliminary: diff.isPreliminary,
        commercialIntentScore,
        intent,
      });
      return {
        input: raw,
        ok: true,
        summary: `Opp ${opp.total}/100 · ${intent} · KD ${diff.difficulty} · Est. ${currency} ${niche.indicativeCpc}`,
        details: {
          intent,
          category,
          wordCount: raw.split(/\s+/).length,
          seoDifficulty: diff.difficulty,
          estCpc: niche.indicativeCpc !== null ? `${currency} ${niche.indicativeCpc}` : null,
          rpmTier: niche.rpmTier,
          commercialIntent: commercialIntentScore,
          opportunityScore: opp.total,
        },
      };
    }

    if (tool === 'domain_age') {
      const dCheck = extractDomainOnly(raw);
      if (!dCheck.ok) {
        return { input: raw, ok: false, summary: 'Blocked/Invalid', details: {}, error: dCheck.error };
      }
      const rdap = await lookupRdapDomain(dCheck.domain);
      return {
        input: raw,
        ok: true,
        summary: rdap.age
          ? `${rdap.age.formatted} (Created ${rdap.creationDate?.slice(0, 10) ?? ''})`
          : 'Unavailable',
        details: {
          apexDomain: rdap.apexDomain,
          age: rdap.age?.formatted ?? 'Unavailable',
          totalDays: rdap.age?.totalDays ?? null,
          created: rdap.creationDate?.slice(0, 10) ?? null,
          expires: rdap.expirationDate?.slice(0, 10) ?? null,
          registrar: rdap.registrar ?? 'Unavailable',
        },
      };
    }

    const urlCheck = sanitizeAndValidateUrl(raw);
    if (!urlCheck.ok) {
      return { input: raw, ok: false, summary: 'Blocked/Invalid', details: {}, error: urlCheck.error };
    }
    const targetUrl = urlCheck.target.url;

    if (tool === 'http_status' || tool === 'redirects' || tool === 'broken_links') {
      const res = await safeFetchWithRedirects(targetUrl, {
        method: tool === 'broken_links' ? 'HEAD' : 'GET',
        timeoutMs: 7000,
        maxBytes: 150_000,
      });
      return {
        input: raw,
        ok: res.status > 0 && res.status < 400,
        statusCode: res.status,
        summary: res.error
          ? `Error: ${res.error}`
          : `HTTP ${res.status} (${res.redirectChain.length} hops, ${res.responseTimeMs}ms)`,
        details: {
          status: res.status,
          finalUrl: res.finalUrl,
          redirectHops: res.redirectChain.length,
          responseTimeMs: res.responseTimeMs,
          https: res.finalUrl.startsWith('https://'),
        },
        error: res.error,
      };
    }

    if (tool === 'tech_stack') {
      const [page, dns] = await Promise.all([
        inspectWebsite(targetUrl, { includeRobotsAndSitemap: false }),
        lookupDnsRecords(urlCheck.target.hostname),
      ]);
      const tech = detectTechnologies(page, dns);
      return {
        input: raw,
        ok: page.httpStatus > 0,
        statusCode: page.httpStatus,
        summary: tech.detected.map((t) => t.name).join(', ') || 'No clear signatures',
        details: {
          httpStatus: page.httpStatus,
          detected: tech.detected.map((t) => t.name).join('; '),
          possible: tech.possible.map((t) => t.name).join('; '),
          server: page.headers['server'] ?? null,
        },
        error: page.error,
      };
    }

    // seo_meta
    const page = await inspectWebsite(targetUrl, { includeRobotsAndSitemap: false });
    return {
      input: raw,
      ok: page.httpStatus > 0,
      statusCode: page.httpStatus,
      summary: page.title
        ? `${page.title.slice(0, 60)} (${page.title.length} chars)`
        : 'Missing Title',
      details: {
        httpStatus: page.httpStatus,
        title: page.title,
        titleLength: page.title?.length ?? 0,
        metaDescription: page.metaDescription,
        descriptionLength: page.metaDescription?.length ?? 0,
        h1: page.headings.h1[0] ?? null,
        canonical: page.canonicalUrl,
        words: page.wordCount,
      },
      error: page.error,
    };
  }

  async function worker() {
    while (index < items.length) {
      const current = index++;
      results[current] = await processOne(items[current]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );

  await recordResearchActivity(env.DB, {
    toolType: 'bulk',
    target: `${tool} (${items.length} items)`,
    toolHref: `/bulk`,
    summaryText: `Processed ${results.filter((r) => r.ok).length}/${items.length} items successfully`,
    dataOrigin: tool === 'keywords' ? 'estimated' : 'public_observable',
    confidence: tool === 'keywords' ? 'low' : 'high',
    source: `Bulk Runner (${tool})`,
  });

  return Response.json({
    tool,
    total: items.length,
    results,
    completedAt: new Date().toISOString(),
  });
};
