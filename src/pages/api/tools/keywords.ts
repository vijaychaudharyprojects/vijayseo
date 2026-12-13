import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit, getOrComputeCached } from '../../../lib/cache/kv-cache';
import { ensureD1Schema, recordResearchActivity } from '../../../lib/db/d1';
import { resolveProviderCredential } from '../../../lib/providers/config-store';
import {
  discoverKeywordsFromPublicSignals,
  type KeywordSuggestionRow,
} from '../../../lib/providers/keywords';
import { logStructured } from '../../../lib/providers/status';

export const prerender = false;

const KeywordsRequestSchema = z.object({
  seed: z.string().trim().min(1, 'Enter a seed keyword').max(200),
  country: z.string().trim().min(2).max(4).default('IN'),
  currency: z.string().trim().min(3).max(5).default('INR'),
  searchEngine: z.string().trim().max(40).optional(),
  intent: z.string().trim().max(30).optional(),
  includeAlpha: z.boolean().optional(),
  refresh: z.boolean().optional(),
});

export interface KeywordsApiResponse {
  seed: string;
  country: string;
  currency: string;
  hasPaidKeywordProvider: boolean;
  providerStatusMessage: string;
  sourcesUsed: string[];
  autocompleteBlockedOrEmpty: boolean;
  keywords: KeywordSuggestionRow[];
  cached: boolean;
  generatedAt: string;
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = KeywordsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid keyword request' },
      { status: 400 },
    );
  }

  const rl = await checkRateLimit(env.CACHE, 'keywords-research', 60, 300);
  if (!rl.allowed) {
    return Response.json(
      { error: 'Rate limit reached. Wait a moment before running more keyword lookups.' },
      { status: 429 },
    );
  }

  const { seed, country, currency, searchEngine, intent, includeAlpha, refresh } =
    parsed.data;

  const kwCred = await resolveProviderCredential(env.DB, 'google-ads');
  const cacheKey = `kw:v1:${country}:${currency}:${seed.toLowerCase()}:${searchEngine ?? 'all'}:${includeAlpha ? 'a' : 'b'}`;

  const cachedRes = await getOrComputeCached(
    env.CACHE,
    cacheKey,
    3600 * 4,
    Boolean(refresh),
    () =>
      discoverKeywordsFromPublicSignals({
        seed,
        countryCode: country,
        currency,
        searchEngine,
        intentFilter: intent,
        includeAlpha,
      }),
  );

  const keywords =
    intent && intent !== 'all'
      ? cachedRes.value.keywords.filter(
          (k) => k.intent.toLowerCase() === intent.toLowerCase(),
        )
      : cachedRes.value.keywords;

  if (env.DB && (await ensureD1Schema(env.DB))) {
    const now = new Date().toISOString();
    // Persist discovered keywords up to 25 top rows for research statistics
    const stmts = keywords.slice(0, 25).map((kw) =>
      env.DB.prepare(
        `INSERT INTO keywords (id, keyword, country, language, intent, category, word_count, created_at)
         VALUES (?, ?, ?, 'en', ?, ?, ?, ?)
         ON CONFLICT(keyword, country, language) DO NOTHING`,
      ).bind(
        crypto.randomUUID(),
        kw.keyword,
        country,
        kw.intent,
        kw.category,
        kw.wordCount,
        now,
      ),
    );
    await env.DB.batch(stmts).catch(() => {});

    await recordResearchActivity(env.DB, {
      toolType: 'keyword',
      target: seed,
      toolHref: `/keywords?q=${encodeURIComponent(seed)}&country=${encodeURIComponent(country)}`,
      summaryText: `${keywords.length} suggestions (${country}/${currency})`,
      dataOrigin: 'estimated',
      confidence: 'low',
      source: cachedRes.value.sourcesUsed.join(', '),
    });
  }

  logStructured('info', 'keyword_research', {
    seed,
    country,
    count: keywords.length,
    cached: cachedRes.cached,
  });

  const payload: KeywordsApiResponse = {
    seed,
    country,
    currency,
    hasPaidKeywordProvider: Boolean(kwCred.apiKey),
    providerStatusMessage: kwCred.apiKey
      ? 'Keyword provider key detected. Public autocomplete + configured provider signals active.'
      : 'No Google Ads / paid Keyword Volume API connected. Showing real Google/Bing suggestions, intent classification, niche benchmarks, and preliminary Opportunity Scores. Import a Keyword Planner / Search Console CSV to attach exact search volumes & CPCs.',
    sourcesUsed: cachedRes.value.sourcesUsed,
    autocompleteBlockedOrEmpty: cachedRes.value.autocompleteBlockedOrEmpty,
    keywords,
    cached: cachedRes.cached,
    generatedAt: new Date().toISOString(),
  };

  return Response.json(payload);
};
