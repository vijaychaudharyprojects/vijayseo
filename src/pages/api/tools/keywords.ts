import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit, getOrComputeCached } from '../../../lib/cache/kv-cache';
import { resolveEffectiveLanguage } from '../../../lib/config/defaults';
import { ensureD1Schema, recordResearchActivity } from '../../../lib/db/d1';
import { resolveProviderCredential } from '../../../lib/providers/config-store';
import {
  discoverKeywordsFromPublicSignals,
  type ExpansionBatch,
  type KeywordSuggestionRow,
} from '../../../lib/providers/keywords';
import { logStructured } from '../../../lib/providers/status';
import { calculateOpportunityScore } from '../../../lib/seo/scoring';

export const prerender = false;

const KeywordsRequestSchema = z.object({
  seed: z.string().trim().min(1, 'Enter a seed keyword').max(200),
  country: z.string().trim().min(2).max(4).default('IN'),
  language: z.string().trim().min(2).max(10).default('auto'),
  currency: z.string().trim().min(3).max(5).default('INR'),
  searchEngine: z.string().trim().max(40).optional(),
  intent: z.string().trim().max(30).optional(),
  includeAlpha: z.boolean().optional(),
  expansionBatch: z
    .enum(['standard', 'alpha_am', 'alpha_nz', 'tools_questions'])
    .optional(),
  refresh: z.boolean().optional(),
});

export interface KeywordsApiResponse {
  seed: string;
  country: string;
  language: string;
  currency: string;
  expansionBatch: ExpansionBatch;
  hasPaidKeywordProvider: boolean;
  providerStatusMessage: string;
  sourcesUsed: string[];
  autocompleteBlockedOrEmpty: boolean;
  keywords: KeywordSuggestionRow[];
  cached: boolean;
  generatedAt: string;
}

interface ProviderMetricRow {
  keyword: string;
  searchVolume: number | null;
  cpc: number | null;
  paidCompetition: number | null;
}

async function fetchExternalKeywordMetrics(
  endpointUrl: string,
  apiKey: string,
  keywords: string[],
  country: string,
  language: string,
  currency: string,
): Promise<Map<string, ProviderMetricRow> | null> {
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        keywords: keywords.slice(0, 100),
        country,
        language,
        currency,
      }),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }

    const json = (await res.json()) as Record<string, unknown>;
    const rawList: unknown[] = Array.isArray(json)
      ? json
      : Array.isArray(json.results)
        ? (json.results as unknown[])
        : Array.isArray(json.data)
          ? (json.data as unknown[])
          : Array.isArray(json.keywords)
            ? (json.keywords as unknown[])
            : [];

    const map = new Map<string, ProviderMetricRow>();
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const kw = String(rec.keyword ?? rec.kw ?? '').trim().toLowerCase();
      if (!kw) continue;

      const volRaw = rec.searchVolume ?? rec.search_volume ?? rec.volume ?? rec.vol;
      const cpcRaw = rec.cpc ?? rec.avg_cpc ?? rec.bid;
      const compRaw = rec.paidCompetition ?? rec.competition ?? rec.comp;

      const searchVolume =
        typeof volRaw === 'number' && Number.isFinite(volRaw) ? Math.round(volRaw) : null;
      const cpc =
        typeof cpcRaw === 'number' && Number.isFinite(cpcRaw) ? Number(cpcRaw.toFixed(2)) : null;
      const paidCompetition =
        typeof compRaw === 'number' && Number.isFinite(compRaw)
          ? Number(compRaw.toFixed(2))
          : null;

      map.set(kw, { keyword: kw, searchVolume, cpc, paidCompetition });
    }

    return map.size > 0 ? map : null;
  } catch {
    return null;
  }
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

  const {
    seed,
    country,
    language,
    currency,
    searchEngine,
    intent,
    includeAlpha,
    expansionBatch = 'standard',
    refresh,
  } = parsed.data;

  const effectiveLang = resolveEffectiveLanguage(country, language);
  const kwCred = await resolveProviderCredential(env.DB, 'google-ads');
  const cacheKey = `kw:v2:${country.toUpperCase()}:${effectiveLang}:${currency.toUpperCase()}:${seed.toLowerCase()}:${searchEngine ?? 'all'}:${expansionBatch}:${includeAlpha ? 'a' : 'b'}`;

  const cachedRes = await getOrComputeCached(
    env.CACHE,
    cacheKey,
    3600 * 4,
    Boolean(refresh),
    () =>
      discoverKeywordsFromPublicSignals({
        seed,
        countryCode: country,
        language: effectiveLang,
        currency,
        searchEngine,
        intentFilter: intent,
        includeAlpha,
        expansionBatch,
      }),
  );

  let keywords =
    intent && intent !== 'all'
      ? cachedRes.value.keywords.filter(
          (k) => k.intent.toLowerCase() === intent.toLowerCase(),
        )
      : cachedRes.value.keywords;

  let externalVolumeApplied = false;
  if (kwCred.apiKey && kwCred.endpointUrl && keywords.length > 0) {
    const providerMap = await fetchExternalKeywordMetrics(
      kwCred.endpointUrl,
      kwCred.apiKey,
      keywords.map((k) => k.keyword),
      country,
      effectiveLang,
      currency,
    );

    if (providerMap) {
      externalVolumeApplied = true;
      keywords = keywords.map((row) => {
        const hit = providerMap.get(row.keyword.toLowerCase());
        if (!hit) return row;
        const nextVol = hit.searchVolume ?? row.searchVolume;
        const nextCpc = hit.cpc ?? row.cpc;
        const nextOpp = calculateOpportunityScore({
          keyword: row.keyword,
          searchVolume: nextVol,
          autocompleteSignalScore: row.autocompleteSignal,
          cpc: nextCpc,
          currency: row.currency,
          countryCode: country,
          seoDifficulty: row.seoDifficulty,
          isDifficultyPreliminary: row.isDifficultyPreliminary,
          commercialIntentScore: row.commercialIntentScore,
          intent: row.intent,
        });
        return {
          ...row,
          searchVolume: nextVol,
          volumeNote:
            nextVol !== null
              ? 'Actual monthly volume retrieved from configured Keyword Provider API.'
              : row.volumeNote,
          cpc: nextCpc,
          cpcNote:
            hit.cpc !== null
              ? 'Actual CPC retrieved from configured Keyword Provider API.'
              : row.cpcNote,
          paidCompetition: hit.paidCompetition ?? row.paidCompetition,
          opportunity: nextOpp,
          dataOrigin: nextVol !== null ? 'actual_provider' : row.dataOrigin,
          confidence: nextVol !== null ? 'high' : row.confidence,
          source: `${row.source} + Keyword API`,
        };
      });
    }
  }

  if (env.DB && (await ensureD1Schema(env.DB))) {
    const now = new Date().toISOString();
    const stmts = keywords.slice(0, 25).map((kw) =>
      env.DB.prepare(
        `INSERT INTO keywords (id, keyword, country, language, intent, category, word_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(keyword, country, language) DO NOTHING`,
      ).bind(
        crypto.randomUUID(),
        kw.keyword,
        country.toUpperCase(),
        effectiveLang,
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
      summaryText: `${keywords.length} keywords (${country}/${effectiveLang}/${currency})`,
      dataOrigin: externalVolumeApplied ? 'actual_provider' : 'estimated',
      confidence: externalVolumeApplied ? 'high' : 'low',
      source: cachedRes.value.sourcesUsed.join(', '),
    });
  }

  logStructured('info', 'keyword_research', {
    seed,
    country,
    language: effectiveLang,
    batch: expansionBatch,
    count: keywords.length,
    cached: cachedRes.cached,
  });

  const payload: KeywordsApiResponse = {
    seed,
    country: country.toUpperCase(),
    language: effectiveLang,
    currency: currency.toUpperCase(),
    expansionBatch,
    hasPaidKeywordProvider: Boolean(kwCred.apiKey),
    providerStatusMessage: externalVolumeApplied
      ? 'Connected Keyword API active — live monthly search volumes and CPC bids applied.'
      : kwCred.apiKey
        ? 'Keyword API key is saved, but add a compatible Keyword REST Endpoint URL in API Settings (or import a CSV) to retrieve exact monthly volumes.'
        : 'Showing real Google, Bing & DuckDuckGo suggestions with Estimated Demand Tiers, localized CPC niche benchmarks, KD breakdown, and Use/Tool Website intent. Connect a Keyword API in Settings or import a Google Keyword Planner / GSC CSV for exact monthly search volumes.',
    sourcesUsed: cachedRes.value.sourcesUsed,
    autocompleteBlockedOrEmpty: cachedRes.value.autocompleteBlockedOrEmpty,
    keywords,
    cached: cachedRes.cached,
    generatedAt: new Date().toISOString(),
  };

  return Response.json(payload);
};
