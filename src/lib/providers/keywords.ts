import {
  resolveEffectiveLanguage,
  resolveMarketPreset,
} from '../config/defaults';
import {
  calculateOpportunityScore,
  classifyKeywordIntent,
  estimatePreliminaryDifficulty,
  matchMonetizationNiche,
  type DifficultyFactor,
  type KeywordCategory,
  type OpportunityScoreResult,
  type SearchIntent,
} from '../seo/scoring';
import type { ConfidenceLevel, DataOrigin } from '../types/seo';

export type ExpansionBatch = 'standard' | 'alpha_am' | 'alpha_nz' | 'tools_questions';

export interface KeywordSuggestionRow {
  keyword: string;
  language: string;
  wordCount: number;
  category: KeywordCategory;
  intent: SearchIntent;
  commercialIntentScore: number;
  searchVolume: number | null;
  estimatedDemandTier: 'Very High' | 'High' | 'Medium' | 'Low';
  estimatedVolumeRange: string;
  volumeNote: string;
  autocompleteSignal: number | null;
  cpc: number | null;
  cpcRange: [number, number] | null;
  rpmTier: 'Very High' | 'High' | 'Medium' | 'Standard';
  cpcNote: string;
  currency: string;
  paidCompetition: number | null;
  seoDifficulty: number;
  difficultyLabel: 'Very Easy' | 'Easy' | 'Medium' | 'Hard';
  difficultyFactors: DifficultyFactor[];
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
  bestRank: number;
  queryHits: number;
  bingMatched: boolean;
  ddgMatched: boolean;
  sources: Set<string>;
}

const LOCALE_MODIFIERS: Record<
  string,
  {
    best: string;
    free: string;
    online: string;
    howTo: string;
    whatIs: string;
    vs: string;
    price: string;
    forWord: string;
    tool: string;
    converter: string;
    alternative: string;
    without: string;
  }
> = {
  en: {
    best: 'best',
    free: 'free',
    online: 'online',
    howTo: 'how to',
    whatIs: 'what is',
    vs: 'vs',
    price: 'price',
    forWord: 'for',
    tool: 'tool',
    converter: 'converter',
    alternative: 'alternative',
    without: 'without',
  },
  hi: {
    best: 'best',
    free: 'free',
    online: 'online',
    howTo: 'kaise kare',
    whatIs: 'kya hai',
    vs: 'vs',
    price: 'price',
    forWord: 'ke liye',
    tool: 'tool',
    converter: 'converter',
    alternative: 'alternative',
    without: 'bina',
  },
  ja: {
    best: 'おすすめ',
    free: '無料',
    online: 'オンライン',
    howTo: 'やり方',
    whatIs: 'とは',
    vs: '比較',
    price: '料金',
    forWord: '向け',
    tool: 'ツール',
    converter: '変換',
    alternative: '代替',
    without: 'なし',
  },
  de: {
    best: 'beste',
    free: 'kostenlos',
    online: 'online',
    howTo: 'wie',
    whatIs: 'was ist',
    vs: 'vergleich',
    price: 'preis',
    forWord: 'für',
    tool: 'tool',
    converter: 'konverter',
    alternative: 'alternative',
    without: 'ohne',
  },
  fr: {
    best: 'meilleur',
    free: 'gratuit',
    online: 'en ligne',
    howTo: 'comment',
    whatIs: 'quest ce que',
    vs: 'vs',
    price: 'prix',
    forWord: 'pour',
    tool: 'outil',
    converter: 'convertisseur',
    alternative: 'alternative',
    without: 'sans',
  },
  es: {
    best: 'mejor',
    free: 'gratis',
    online: 'online',
    howTo: 'como',
    whatIs: 'que es',
    vs: 'vs',
    price: 'precio',
    forWord: 'para',
    tool: 'herramienta',
    converter: 'convertidor',
    alternative: 'alternativa',
    without: 'sin',
  },
  pt: {
    best: 'melhor',
    free: 'gratis',
    online: 'online',
    howTo: 'como',
    whatIs: 'o que e',
    vs: 'vs',
    price: 'preco',
    forWord: 'para',
    tool: 'ferramenta',
    converter: 'conversor',
    alternative: 'alternativa',
    without: 'sem',
  },
  ar: {
    best: 'افضل',
    free: 'مجاني',
    online: 'اون لاين',
    howTo: 'كيف',
    whatIs: 'ما هو',
    vs: 'مقارنة',
    price: 'سعر',
    forWord: 'لـ',
    tool: 'أداة',
    converter: 'تحويل',
    alternative: 'بديل',
    without: 'بدون',
  },
  ko: {
    best: '추천',
    free: '무료',
    online: '온라인',
    howTo: '방법',
    whatIs: '이란',
    vs: '비교',
    price: '가격',
    forWord: '용',
    tool: '도구',
    converter: '변환',
    alternative: '대체',
    without: '없이',
  },
  id: {
    best: 'terbaik',
    free: 'gratis',
    online: 'online',
    howTo: 'cara',
    whatIs: 'apa itu',
    vs: 'vs',
    price: 'harga',
    forWord: 'untuk',
    tool: 'alat',
    converter: 'konverter',
    alternative: 'alternatif',
    without: 'tanpa',
  },
  it: {
    best: 'migliore',
    free: 'gratis',
    online: 'online',
    howTo: 'come',
    whatIs: 'cos e',
    vs: 'vs',
    price: 'prezzo',
    forWord: 'per',
    tool: 'strumento',
    converter: 'convertitore',
    alternative: 'alternativa',
    without: 'senza',
  },
  nl: {
    best: 'beste',
    free: 'gratis',
    online: 'online',
    howTo: 'hoe',
    whatIs: 'wat is',
    vs: 'vs',
    price: 'prijs',
    forWord: 'voor',
    tool: 'tool',
    converter: 'omzetten',
    alternative: 'alternatief',
    without: 'zonder',
  },
  tr: {
    best: 'en iyi',
    free: 'ücretsiz',
    online: 'online',
    howTo: 'nasıl',
    whatIs: 'nedir',
    vs: 'karşılaştırma',
    price: 'fiyat',
    forWord: 'için',
    tool: 'araç',
    converter: 'dönüştürücü',
    alternative: 'alternatif',
    without: 'olmadan',
  },
};

function getLocaleMods(lang: string) {
  return LOCALE_MODIFIERS[lang] ?? LOCALE_MODIFIERS.en;
}

function buildQueriesForBatch(
  seed: string,
  countryCode: string,
  lang: string,
  batch: ExpansionBatch,
  includeAlpha?: boolean,
): string[] {
  const market = resolveMarketPreset(countryCode);
  const m = getLocaleMods(lang);
  const countryTerm = market.countryName.toLowerCase();

  if (batch === 'alpha_am') {
    const letters = 'abcdefghijklm'.split('').map((ch) => `${seed} ${ch}`);
    return [...letters, `${seed} 1`, `${seed} 2`, `${seed} 5`, `${seed} 0`];
  }

  if (batch === 'alpha_nz') {
    const letters = 'nopqrstuvwxyz'.split('').map((ch) => `${seed} ${ch}`);
    return [...letters, `${seed} 3`, `${seed} 4`, `${seed} 6`, `${seed} 9`];
  }

  if (batch === 'tools_questions') {
    return [
      `${seed} ${m.online}`,
      `${seed} ${m.free}`,
      `${seed} ${m.tool}`,
      `${seed} ${m.converter}`,
      `${seed} ${m.without}`,
      `${seed} ${m.alternative}`,
      `${m.howTo} ${seed}`,
      `${m.whatIs} ${seed}`,
      `${seed} ${m.forWord}`,
      `${seed} bulk`,
      `${seed} api`,
      `${seed} app`,
      `${seed} chrome extension`,
      `${seed} website`,
      `${seed} software`,
      `${seed} tutorial`,
      `${seed} review`,
      `${seed} 2026`,
    ];
  }

  // Standard batch: carefully balanced ~18-24 queries (well under Worker 50 subrequest cap)
  const base = [
    seed,
    `${seed} ${countryTerm}`,
    `${m.best} ${seed}`,
    `${m.free} ${seed}`,
    `${seed} ${m.online}`,
    `${seed} ${m.free}`,
    `${m.howTo} ${seed}`,
    `${m.whatIs} ${seed}`,
    `${seed} ${m.vs}`,
    `${seed} ${m.price}`,
    `${seed} ${m.forWord}`,
    `${seed} ${m.tool}`,
    `${seed} ${m.alternative}`,
    `${seed} a`,
    `${seed} c`,
    `${seed} f`,
    `${seed} p`,
    `${seed} s`,
  ];

  if (includeAlpha) {
    base.push(`${seed} b`, `${seed} d`, `${seed} m`, `${seed} t`, `${seed} w`);
  }

  return Array.from(new Set(base.map((q) => q.replace(/\s+/g, ' ').trim())));
}

async function fetchGoogleSuggestions(
  query: string,
  countryCode: string,
  lang: string,
): Promise<{ text: string; relevance: number | null; rank: number }[]> {
  try {
    const gl = countryCode.toLowerCase();
    const hl = lang.toLowerCase();
    const url = `https://suggestqueries.google.com/complete/search?client=chrome&gl=${encodeURIComponent(gl)}&hl=${encodeURIComponent(hl)}&q=${encodeURIComponent(query)}`;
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
        rank: idx,
      }));
  } catch {
    return [];
  }
}

async function fetchBingSuggestions(
  query: string,
  bingMkt: string,
): Promise<{ text: string; rank: number }[]> {
  try {
    const url = `https://api.bing.com/osjson.aspx?query=${encodeURIComponent(query)}&mkt=${encodeURIComponent(bingMkt)}`;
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
      .map((s, idx) => ({ text: s.trim().toLowerCase(), rank: idx }));
  } catch {
    return [];
  }
}

async function fetchDuckDuckGoSuggestions(
  query: string,
  ddgRegion: string,
): Promise<{ text: string; rank: number }[]> {
  try {
    const url = `https://duckduckgo.com/ac/?q=${encodeURIComponent(query)}&kl=${encodeURIComponent(ddgRegion)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      headers: { 'User-Agent': 'Mozilla/5.0 VijaySEO/1.0' },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return [];
    }
    const json = (await res.json()) as Array<{ phrase?: string }>;
    if (!Array.isArray(json)) return [];
    return json
      .map((item, idx) => ({
        text: typeof item.phrase === 'string' ? item.phrase.trim().toLowerCase() : '',
        rank: idx,
      }))
      .filter((item) => item.text.length > 0);
  } catch {
    return [];
  }
}

function estimateDemandBand(
  autocompleteSignal: number | null,
  marketScale: 'mega' | 'large' | 'medium',
  multiEngineCount: number,
): {
  tier: 'Very High' | 'High' | 'Medium' | 'Low';
  rangeLabel: string;
} {
  const sig = autocompleteSignal ?? 32;
  const boosted = Math.min(100, sig + (multiEngineCount >= 2 ? 6 : 0));

  if (boosted >= 82) {
    return {
      tier: 'Very High',
      rangeLabel: marketScale === 'mega' ? '10K–100K+ /mo (Est.)' : '5K–50K+ /mo (Est.)',
    };
  }
  if (boosted >= 60) {
    return {
      tier: 'High',
      rangeLabel: marketScale === 'mega' ? '1K–10K /mo (Est.)' : '500–5K /mo (Est.)',
    };
  }
  if (boosted >= 38) {
    return {
      tier: 'Medium',
      rangeLabel: marketScale === 'mega' ? '100–1K /mo (Est.)' : '50–500 /mo (Est.)',
    };
  }
  return {
    tier: 'Low',
    rangeLabel: '10–100 /mo (Est.)',
  };
}

export async function discoverKeywordsFromPublicSignals(input: {
  seed: string;
  countryCode: string;
  language?: string;
  currency: string;
  searchEngine?: string;
  intentFilter?: string;
  includeAlpha?: boolean;
  expansionBatch?: ExpansionBatch;
}): Promise<{
  keywords: KeywordSuggestionRow[];
  sourcesUsed: string[];
  effectiveLanguage: string;
  autocompleteBlockedOrEmpty: boolean;
}> {
  const seed = input.seed.trim().toLowerCase();
  const countryCode = input.countryCode.toUpperCase();
  const currency = input.currency.toUpperCase();
  const market = resolveMarketPreset(countryCode);
  const effectiveLanguage = resolveEffectiveLanguage(countryCode, input.language);
  const batch: ExpansionBatch = input.expansionBatch ?? 'standard';

  const queries = buildQueriesForBatch(
    seed,
    countryCode,
    effectiveLanguage,
    batch,
    input.includeAlpha,
  );

  const map = new Map<string, AutocompleteCandidate>();

  const addCandidate = (
    kw: string,
    sourceLabel: string,
    relevance: number | null,
    rank: number,
    engine: 'google' | 'bing' | 'ddg' | 'seed',
  ) => {
    const normalized = kw.replace(/\s+/g, ' ').trim();
    if (!normalized) return;
    const existing = map.get(normalized);
    if (!existing) {
      map.set(normalized, {
        keyword: normalized,
        googleRelevance: relevance,
        bestRank: rank,
        queryHits: 1,
        bingMatched: engine === 'bing',
        ddgMatched: engine === 'ddg',
        sources: new Set([sourceLabel]),
      });
    } else {
      existing.sources.add(sourceLabel);
      existing.queryHits += 1;
      if (rank < existing.bestRank) existing.bestRank = rank;
      if (engine === 'bing') existing.bingMatched = true;
      if (engine === 'ddg') existing.ddgMatched = true;
      if (
        relevance !== null &&
        (existing.googleRelevance === null || relevance > existing.googleRelevance)
      ) {
        existing.googleRelevance = relevance;
      }
    }
  };

  // Seed input starts with neutral relevance (so Google/Bing real signal sets its score accurately)
  addCandidate(seed, 'Seed Input', null, 5, 'seed');

  const googleEnabled = input.searchEngine !== 'bing.com';
  const bingEnabled = input.searchEngine !== 'google-only';
  const ddgEnabled = input.searchEngine === 'all' || !input.searchEngine;

  // Keep total worker subrequests safely <= ~36 per invocation
  const googleQueries = queries.slice(0, 22);
  const bingQueries = queries.slice(0, 7);
  const ddgQueries = ddgEnabled ? queries.slice(0, 5) : [];

  const [googleBatch, bingBatch, ddgBatch] = await Promise.all([
    googleEnabled
      ? Promise.all(
          googleQueries.map((q) =>
            fetchGoogleSuggestions(q, countryCode, effectiveLanguage),
          ),
        )
      : Promise.resolve([]),
    bingEnabled
      ? Promise.all(bingQueries.map((q) => fetchBingSuggestions(q, market.bingMkt)))
      : Promise.resolve([]),
    ddgEnabled
      ? Promise.all(
          ddgQueries.map((q) => fetchDuckDuckGoSuggestions(q, market.ddgRegion)),
        )
      : Promise.resolve([]),
  ]);

  let googleHits = 0;
  for (const list of googleBatch) {
    for (const item of list) {
      googleHits += 1;
      addCandidate(item.text, 'Google Autocomplete', item.relevance, item.rank, 'google');
    }
  }

  let bingHits = 0;
  for (const list of bingBatch) {
    for (const item of list) {
      bingHits += 1;
      addCandidate(item.text, 'Bing Autosuggest', null, item.rank, 'bing');
    }
  }

  let ddgHits = 0;
  for (const list of ddgBatch) {
    for (const item of list) {
      ddgHits += 1;
      addCandidate(item.text, 'DuckDuckGo Suggest', null, item.rank, 'ddg');
    }
  }

  // Deterministic modifier fallback ONLY when external autocomplete APIs are offline/rate-limited
  const mods = getLocaleMods(effectiveLanguage);
  const fallbackModifiers =
    googleHits === 0 && bingHits === 0 && ddgHits === 0
      ? [
          `${seed}`,
          `${mods.best} ${seed}`,
          `${mods.free} ${seed}`,
          `${seed} ${mods.online}`,
          `${seed} ${mods.tool}`,
          `${seed} ${mods.converter}`,
          `${seed} ${mods.price}`,
          `${seed} ${mods.alternative}`,
          `${mods.howTo} ${seed}`,
          `${seed} ${market.countryName.toLowerCase()}`,
        ]
      : [];

  for (let i = 0; i < fallbackModifiers.length; i++) {
    addCandidate(fallbackModifiers[i], 'Modifier Pattern Expansion', null, i + 4, 'seed');
  }

  const rows: KeywordSuggestionRow[] = [];

  for (const cand of map.values()) {
    const { intent, category, commercialIntentScore } = classifyKeywordIntent(
      cand.keyword,
    );
    const diff = estimatePreliminaryDifficulty(cand.keyword, null, {
      countryCode,
    });
    const niche = matchMonetizationNiche(cand.keyword, currency, countryCode);

    const hasGoogle = cand.sources.has('Google Autocomplete');
    const engineCount =
      (hasGoogle ? 1 : 0) + (cand.bingMatched ? 1 : 0) + (cand.ddgMatched ? 1 : 0);

    // Derive 0-100 autocomplete prominence signal (NOT raw Google Ads volume)
    let autocompleteSignal: number | null = null;
    if (cand.googleRelevance !== null) {
      autocompleteSignal = Math.max(
        22,
        Math.min(98, Math.round((cand.googleRelevance - 300) / 10)),
      );
    } else if (hasGoogle) {
      autocompleteSignal = Math.max(30, Math.min(94, 90 - cand.bestRank * 6));
    } else if (cand.bingMatched || cand.ddgMatched) {
      autocompleteSignal = Math.max(28, Math.min(78, 66 - cand.bestRank * 4));
    }
    if (autocompleteSignal !== null && cand.queryHits > 1) {
      autocompleteSignal = Math.min(
        98,
        autocompleteSignal + Math.min(10, (cand.queryHits - 1) * 3),
      );
    }

    const demand = estimateDemandBand(
      autocompleteSignal,
      market.marketScale,
      engineCount,
    );

    const opportunity = calculateOpportunityScore({
      keyword: cand.keyword,
      searchVolume: null,
      autocompleteSignalScore: autocompleteSignal,
      cpc: niche.indicativeCpc,
      currency,
      countryCode,
      seoDifficulty: diff.difficulty,
      isDifficultyPreliminary: diff.isPreliminary,
      commercialIntentScore,
      intent,
    });

    const sourceList = [...cand.sources];
    const hasAutocomplete = sourceList.some(
      (s) => s.includes('Autocomplete') || s.includes('Bing') || s.includes('DuckDuckGo'),
    );

    rows.push({
      keyword: cand.keyword,
      language: effectiveLanguage,
      wordCount: cand.keyword.split(/\s+/).filter(Boolean).length,
      category,
      intent,
      commercialIntentScore,
      searchVolume: null,
      estimatedDemandTier: demand.tier,
      estimatedVolumeRange: demand.rangeLabel,
      volumeNote:
        'Estimated demand tier derived from live Google/Bing/DuckDuckGo autocomplete prominence & rank — not raw Google Ads search volume. Connect a Keyword API or import CSV for exact monthly volume.',
      autocompleteSignal,
      cpc: niche.indicativeCpc,
      cpcRange: niche.indicativeRange,
      rpmTier: niche.rpmTier,
      cpcNote: niche.note,
      currency,
      paidCompetition: null,
      seoDifficulty: diff.difficulty,
      difficultyLabel: diff.label,
      difficultyFactors: diff.factors,
      isDifficultyPreliminary: diff.isPreliminary,
      opportunity,
      monetizationNiche: niche.niche,
      monetizationModels: niche.models,
      dataOrigin: 'estimated',
      confidence: hasAutocomplete ? 'low' : 'insufficient',
      source: sourceList.join(' + '),
    });
  }

  const filtered =
    input.intentFilter && input.intentFilter !== 'all'
      ? rows.filter((r) => r.intent.toLowerCase() === input.intentFilter?.toLowerCase())
      : rows;

  filtered.sort((a, b) => b.opportunity.total - a.opportunity.total);

  const sourcesUsed: string[] = [];
  if (googleHits > 0) sourcesUsed.push('Google Autocomplete');
  if (bingHits > 0) sourcesUsed.push('Bing Autosuggest');
  if (ddgHits > 0) sourcesUsed.push('DuckDuckGo Suggest');
  if (sourcesUsed.length === 0) sourcesUsed.push('Modifier Expansion (Offline Fallback)');

  return {
    keywords: filtered.slice(0, 300),
    sourcesUsed,
    effectiveLanguage,
    autocompleteBlockedOrEmpty: googleHits === 0 && bingHits === 0 && ddgHits === 0,
  };
}
