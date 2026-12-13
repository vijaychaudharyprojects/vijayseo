import {
  calculateOpportunityScore,
  classifyKeywordIntent,
  estimatePreliminaryDifficulty,
  matchMonetizationNiche,
  type KeywordCategory,
  type OpportunityScoreResult,
  type SearchIntent,
} from '../seo/scoring';
import type { ConfidenceLevel, DataOrigin } from '../types/seo';

export interface KeywordSuggestionRow {
  keyword: string;
  wordCount: number;
  category: KeywordCategory;
  intent: SearchIntent;
  commercialIntentScore: number;
  searchVolume: number | null;
  volumeNote: string;
  autocompleteSignal: number | null;
  cpc: number | null;
  cpcNote: string;
  currency: string;
  paidCompetition: number | null;
  seoDifficulty: number;
  difficultyLabel: 'Very Easy' | 'Easy' | 'Medium' | 'Hard';
  isDifficultyPreliminary: boolean;
  opportunity: OpportunityScoreResult;
  monetizationNiche: string;
  monetizationModels: string[];
  dataOrigin: DataOrigin;
  confidence: ConfidenceLevel;
  source: string;
}

interface AutocompleteCandidate {
  keyword: string;
  googleRelevance: number | null;
  bingMatched: boolean;
  sources: Set<string>;
}

async function fetchGoogleSuggestions(
  query: string,
  countryCode: string,
): Promise<{ text: string; relevance: number | null }[]> {
  try {
    const gl = countryCode.toLowerCase();
    const url = `https://suggestqueries.google.com/complete/search?client=chrome&gl=${encodeURIComponent(gl)}&hl=en&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'Mozilla/5.0 VijaySEO/1.0' },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return [];
    }
    const json = (await res.json()) as unknown[];
    const list = Array.isArray(json[1]) ? (json[1] as string[]) : [];
    const meta = (json[3] ?? {}) as Record<string, unknown>;
    const relevances = Array.isArray(meta['google:suggestrelevance'])
      ? (meta['google:suggestrelevance'] as number[])
      : [];

    return list
      .filter((s) => typeof s === 'string' && s.trim().length > 0)
      .map((text, idx) => ({
        text: text.trim().toLowerCase(),
        relevance: typeof relevances[idx] === 'number' ? relevances[idx] : null,
      }));
  } catch {
    return [];
  }
}

async function fetchBingSuggestions(query: string): Promise<string[]> {
  try {
    const url = `https://api.bing.com/osjson.aspx?query=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'Mozilla/5.0 VijaySEO/1.0' },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return [];
    }
    const json = (await res.json()) as unknown[];
    const list = Array.isArray(json[1]) ? (json[1] as string[]) : [];
    return list
      .filter((s) => typeof s === 'string' && s.trim().length > 0)
      .map((s) => s.trim().toLowerCase());
  } catch {
    return [];
  }
}

export async function discoverKeywordsFromPublicSignals(input: {
  seed: string;
  countryCode: string;
  currency: string;
  searchEngine?: string;
  intentFilter?: string;
  includeAlpha?: boolean;
}): Promise<{
  keywords: KeywordSuggestionRow[];
  sourcesUsed: string[];
  autocompleteBlockedOrEmpty: boolean;
}> {
  const seed = input.seed.trim().toLowerCase();
  const countryCode = input.countryCode.toUpperCase();
  const currency = input.currency.toUpperCase();

  const queries = [
    seed,
    `best ${seed}`,
    `how to ${seed}`,
    `what is ${seed}`,
    `${seed} vs`,
    `${seed} price`,
    `${seed} for`,
    `${seed} ${countryCode === 'IN' ? 'india' : 'online'}`,
  ];

  if (input.includeAlpha) {
    queries.push(`${seed} a`, `${seed} c`, `${seed} f`, `${seed} s`, `${seed} t`);
  }

  const map = new Map<string, AutocompleteCandidate>();

  const addCandidate = (
    kw: string,
    sourceLabel: string,
    relevance: number | null,
    isBing = false,
  ) => {
    const normalized = kw.replace(/\s+/g, ' ').trim();
    if (!normalized) return;
    const existing = map.get(normalized);
    if (!existing) {
      map.set(normalized, {
        keyword: normalized,
        googleRelevance: relevance,
        bingMatched: isBing,
        sources: new Set([sourceLabel]),
      });
    } else {
      existing.sources.add(sourceLabel);
      if (isBing) existing.bingMatched = true;
      if (
        relevance !== null &&
        (existing.googleRelevance === null || relevance > existing.googleRelevance)
      ) {
        existing.googleRelevance = relevance;
      }
    }
  };

  // Ensure seed itself is always evaluated
  addCandidate(seed, 'Seed Input', 900, false);

  const googleEnabled = input.searchEngine !== 'bing.com';
  const bingEnabled = input.searchEngine !== 'google-only';

  const googleBatch = googleEnabled
    ? await Promise.all(queries.map((q) => fetchGoogleSuggestions(q, countryCode)))
    : [];
  const bingBatch = bingEnabled
    ? await Promise.all(queries.slice(0, 5).map((q) => fetchBingSuggestions(q)))
    : [];

  let googleHits = 0;
  for (const list of googleBatch) {
    for (const item of list) {
      googleHits += 1;
      addCandidate(item.text, 'Google Autocomplete', item.relevance, false);
    }
  }

  let bingHits = 0;
  for (const list of bingBatch) {
    for (const kw of list) {
      bingHits += 1;
      addCandidate(kw, 'Bing Suggestions', null, true);
    }
  }

  // Deterministic modifier fallback ONLY when external autocomplete APIs are offline/rate-limited
  const fallbackModifiers =
    googleHits === 0 && bingHits === 0
      ? [
          `${seed}`,
          `best ${seed}`,
          `${seed} pricing`,
          `${seed} alternatives`,
          `${seed} vs competitors`,
          `how to choose ${seed}`,
          `${seed} for small business`,
          `${seed} free tools`,
          `${seed} review`,
          `${seed} in ${countryCode === 'IN' ? 'india' : countryCode.toLowerCase()}`,
        ]
      : [];

  for (const kw of fallbackModifiers) {
    addCandidate(kw, 'Modifier Pattern Expansion', null, false);
  }

  const rows: KeywordSuggestionRow[] = [];

  for (const cand of map.values()) {
    const { intent, category, commercialIntentScore } = classifyKeywordIntent(
      cand.keyword,
    );
    const diff = estimatePreliminaryDifficulty(cand.keyword);
    const niche = matchMonetizationNiche(cand.keyword, currency);

    // Map Google suggestrelevance (typically 500-1300) into an explicitly labelled 0-100 autocomplete signal
    const autocompleteSignal =
      cand.googleRelevance !== null
        ? Math.max(20, Math.min(98, Math.round((cand.googleRelevance - 300) / 10)))
        : cand.bingMatched
          ? 48
          : null;

    const opportunity = calculateOpportunityScore({
      keyword: cand.keyword,
      searchVolume: null,
      autocompleteSignalScore: autocompleteSignal,
      cpc: niche.indicativeCpc,
      currency,
      seoDifficulty: diff.difficulty,
      isDifficultyPreliminary: diff.isPreliminary,
      commercialIntentScore,
      intent,
    });

    const sourceList = [...cand.sources];
    const hasAutocomplete = sourceList.some((s) => s.includes('Autocomplete') || s.includes('Bing'));

    rows.push({
      keyword: cand.keyword,
      wordCount: cand.keyword.split(/\s+/).filter(Boolean).length,
      category,
      intent,
      commercialIntentScore,
      searchVolume: null,
      volumeNote:
        'Actual search volume unavailable without Google Ads / Keyword API or CSV import. Autocomplete signal is NOT search volume.',
      autocompleteSignal,
      cpc: niche.indicativeCpc,
      cpcNote: niche.note,
      currency,
      paidCompetition: null,
      seoDifficulty: diff.difficulty,
      difficultyLabel: diff.label,
      isDifficultyPreliminary: diff.isPreliminary,
      opportunity,
      monetizationNiche: niche.niche,
      monetizationModels: niche.models,
      dataOrigin: hasAutocomplete ? 'estimated' : 'estimated',
      confidence: hasAutocomplete ? 'low' : 'insufficient',
      source: sourceList.join(' + '),
    });
  }

  const filtered = input.intentFilter && input.intentFilter !== 'all'
    ? rows.filter((r) => r.intent.toLowerCase() === input.intentFilter?.toLowerCase())
    : rows;

  filtered.sort((a, b) => b.opportunity.total - a.opportunity.total);

  const sourcesUsed: string[] = [];
  if (googleHits > 0) sourcesUsed.push('Google Autocomplete');
  if (bingHits > 0) sourcesUsed.push('Bing Autosuggest');
  if (sourcesUsed.length === 0) sourcesUsed.push('Modifier Expansion (Offline Fallback)');

  return {
    keywords: filtered.slice(0, 120),
    sourcesUsed,
    autocompleteBlockedOrEmpty: googleHits === 0 && bingHits === 0,
  };
}
