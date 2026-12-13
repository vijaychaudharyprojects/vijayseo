import type { ConfidenceLevel, DataOrigin } from '../types/seo';

export type SearchIntent =
  | 'Informational'
  | 'Commercial'
  | 'Transactional'
  | 'Navigational';

export type KeywordCategory =
  | 'related'
  | 'long_tail'
  | 'question'
  | 'comparison'
  | 'commercial'
  | 'informational'
  | 'transactional'
  | 'local';

export interface OpportunityFactor {
  name: string;
  weight: number;
  score: number;
  explanation: string;
}

export interface OpportunityScoreResult {
  total: number;
  isPreliminary: boolean;
  factors: OpportunityFactor[];
  methodology: string;
}

export function classifyKeywordIntent(keyword: string): {
  intent: SearchIntent;
  category: KeywordCategory;
  commercialIntentScore: number;
} {
  const k = keyword.toLowerCase();
  const words = k.split(/\s+/).filter(Boolean);

  const isQuestion =
    /^(how|what|why|when|where|which|who|can|does|is|are|should|will)\b/.test(k) ||
    /\b(how to|what is|why does)\b/.test(k);
  const isComparison = /\b(vs|versus|or|alternative|alternatives|compare|comparison)\b/.test(k);
  const isTransactional =
    /\b(buy|price|pricing|cost|discount|coupon|deal|hire|quote|book|order|subscribe|download|free trial|demo|plan|plans|near me)\b/.test(
      k,
    );
  const isLocal = /\b(near me|in india|india|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|pune|uk|usa)\b/.test(
    k,
  );
  const isCommercial =
    /\b(best|top|review|reviews|software|tool|tools|platform|crm|erp|hosting|agency|service|services|insurance|loan|credit card|course|certification)\b/.test(
      k,
    );

  let intent: SearchIntent = 'Informational';
  let category: KeywordCategory = words.length >= 4 ? 'long_tail' : 'related';
  let commercialIntentScore = 22;

  if (isTransactional) {
    intent = 'Transactional';
    category = isLocal ? 'local' : 'transactional';
    commercialIntentScore = 88;
  } else if (isComparison) {
    intent = 'Commercial';
    category = 'comparison';
    commercialIntentScore = 76;
  } else if (isCommercial) {
    intent = 'Commercial';
    category = isLocal ? 'local' : 'commercial';
    commercialIntentScore = 70;
  } else if (isQuestion) {
    intent = 'Informational';
    category = 'question';
    commercialIntentScore = 30;
  } else if (isLocal) {
    intent = 'Commercial';
    category = 'local';
    commercialIntentScore = 62;
  } else if (words.length >= 4) {
    intent = 'Informational';
    category = 'long_tail';
    commercialIntentScore = 35;
  }

  return { intent, category, commercialIntentScore };
}

export function estimatePreliminaryDifficulty(
  keyword: string,
  serpOverrideScore?: number | null,
): {
  difficulty: number;
  label: 'Very Easy' | 'Easy' | 'Medium' | 'Hard';
  isPreliminary: boolean;
  note: string;
} {
  if (typeof serpOverrideScore === 'number' && !Number.isNaN(serpOverrideScore)) {
    const clamped = Math.max(0, Math.min(100, Math.round(serpOverrideScore)));
    const label =
      clamped <= 24 ? 'Very Easy' : clamped <= 44 ? 'Easy' : clamped <= 69 ? 'Medium' : 'Hard';
    return {
      difficulty: clamped,
      label,
      isPreliminary: false,
      note: 'Calculated from live/imported SERP competition signals.',
    };
  }

  const words = keyword.trim().split(/\s+/).filter(Boolean);
  const { intent } = classifyKeywordIntent(keyword);

  // Preliminary organic difficulty considers specificity & commercial competitiveness (never just low volume!)
  let base = 52;
  if (words.length >= 6) base -= 22;
  else if (words.length === 5) base -= 16;
  else if (words.length === 4) base -= 10;
  else if (words.length <= 2) base += 18;

  if (intent === 'Transactional') base += 12;
  else if (intent === 'Commercial') base += 7;
  else if (/^(how|what|why)\b/i.test(keyword)) base -= 6;

  if (/\b(2025|2026|2027|for beginners|step by step|example|template|checklist)\b/i.test(keyword)) {
    base -= 7;
  }

  const difficulty = Math.max(8, Math.min(92, base));
  const label =
    difficulty <= 24
      ? 'Very Easy'
      : difficulty <= 44
        ? 'Easy'
        : difficulty <= 69
          ? 'Medium'
          : 'Hard';

  return {
    difficulty,
    label,
    isPreliminary: true,
    note: 'Preliminary organic difficulty estimate (phrase specificity & intent); attach SERP analysis for full SERP difficulty.',
  };
}

export function calculateOpportunityScore(input: {
  keyword: string;
  searchVolume: number | null;
  autocompleteSignalScore?: number | null; // 0-100 prominence from autocomplete order/relevance, NOT search volume
  cpc: number | null;
  currency: string;
  seoDifficulty: number;
  isDifficultyPreliminary: boolean;
  commercialIntentScore: number;
  intent: SearchIntent;
  hasSerpData?: boolean;
  serpWeakSpotsCount?: number;
}): OpportunityScoreResult {
  // 1. Demand / Volume Factor (30%)
  let demandScore = 35;
  let demandExplanation =
    'No actual search-volume provider connected; baseline demand weight applied.';
  if (typeof input.searchVolume === 'number' && input.searchVolume >= 0) {
    // Log-scale mapping from 10 to 50,000+ monthly searches
    demandScore = Math.min(100, Math.round(Math.log10(Math.max(10, input.searchVolume)) * 22));
    demandExplanation = `Actual/imported monthly search volume (${input.searchVolume.toLocaleString()}) scored on log10 demand curve.`;
  } else if (typeof input.autocompleteSignalScore === 'number') {
    demandScore = Math.max(20, Math.min(85, Math.round(input.autocompleteSignalScore)));
    demandExplanation = `Preliminary autocomplete prominence (${demandScore}/100) from suggestion engine presence (not raw search volume).`;
  }

  // 2. Organic Difficulty Inverse Factor (30%)
  const difficultyInverse = Math.max(0, Math.min(100, 100 - input.seoDifficulty));
  const difficultyExplanation = input.isDifficultyPreliminary
    ? `Inverse of preliminary organic difficulty (${input.seoDifficulty}/100).`
    : `Inverse of SERP-verified organic difficulty (${input.seoDifficulty}/100).`;

  // 3. Commercial Value & CPC Factor (20%)
  let commercialScore = input.commercialIntentScore;
  let commercialExplanation = `Commercial intent score ${input.commercialIntentScore}/100 (${input.intent}).`;
  if (typeof input.cpc === 'number' && input.cpc > 0) {
    const usdEquivalent = input.currency === 'INR' ? input.cpc / 84 : input.cpc;
    const cpcBoost = Math.min(100, Math.round(usdEquivalent * 15));
    commercialScore = Math.round(input.commercialIntentScore * 0.55 + cpcBoost * 0.45);
    commercialExplanation = `Combined intent (${input.commercialIntentScore}/100) and CPC (${input.currency} ${input.cpc.toFixed(2)}).`;
  }

  // 4. SERP Competition / Ranking Opportunity Factor (20%)
  let serpScore = 45;
  let serpExplanation =
    'Preliminary ranking opportunity (live SERP competition not yet fetched).';
  if (input.hasSerpData) {
    const weakSpots = input.serpWeakSpotsCount ?? 0;
    serpScore = Math.min(100, 35 + weakSpots * 15);
    serpExplanation = `${weakSpots} potentially beatable SERP signal(s) (forums, thin pages, or Q&A results).`;
  } else if (input.keyword.trim().split(/\s+/).length >= 4) {
    serpScore = 58;
    serpExplanation = 'Long-tail query structure generally offers clearer intent targeting (preliminary).';
  }

  const weighted =
    demandScore * 0.3 +
    difficultyInverse * 0.3 +
    commercialScore * 0.2 +
    serpScore * 0.2;

  const total = Math.max(0, Math.min(100, Math.round(weighted)));
  const isPreliminary =
    input.searchVolume === null || input.isDifficultyPreliminary || !input.hasSerpData;

  return {
    total,
    isPreliminary,
    factors: [
      {
        name: 'Search Demand',
        weight: 30,
        score: demandScore,
        explanation: demandExplanation,
      },
      {
        name: 'Organic Winnability (100 - KD)',
        weight: 30,
        score: difficultyInverse,
        explanation: difficultyExplanation,
      },
      {
        name: 'Commercial Value & CPC',
        weight: 20,
        score: commercialScore,
        explanation: commercialExplanation,
      },
      {
        name: 'SERP Opportunity',
        weight: 20,
        score: serpScore,
        explanation: serpExplanation,
      },
    ],
    methodology:
      'Opportunity Score = 0.30*(Demand) + 0.30*(100 - Organic Difficulty) + 0.20*(Commercial/CPC) + 0.20*(SERP Opportunity). Paid competition is never conflated with organic difficulty.',
  };
}

export interface NicheCpcBenchmark {
  niche: string;
  monetizationModels: string[];
  indicativeRangeInr: [number, number];
  indicativeRangeUsd: [number, number];
  patterns: RegExp[];
}

export const NICHE_BENCHMARKS: NicheCpcBenchmark[] = [
  {
    niche: 'Insurance',
    monetizationModels: ['Lead Generation', 'Finance Affiliate', 'AdSense High-Tier'],
    indicativeRangeInr: [45, 280],
    indicativeRangeUsd: [2.5, 18.0],
    patterns: [/\b(insurance|policy|claim|term plan|health cover|car insurance|life cover|premium)\b/i],
  },
  {
    niche: 'Finance & Banking',
    monetizationModels: ['Credit/Loan Affiliate', 'Lead Generation', 'AdSense Finance'],
    indicativeRangeInr: [35, 220],
    indicativeRangeUsd: [1.8, 12.0],
    patterns: [/\b(loan|emi|mortgage|credit card|demat|mutual fund|trading|broker|bank|tax|gst|accounting|investment)\b/i],
  },
  {
    niche: 'SaaS & Cloud Software',
    monetizationModels: ['SaaS Recurring Affiliate', 'B2B Lead Gen', 'Product Comparison'],
    indicativeRangeInr: [40, 260],
    indicativeRangeUsd: [2.0, 15.0],
    patterns: [/\b(crm|erp|saas|software|cloud|hosting|vps|api|automation|payroll|hris|billing|invoice)\b/i],
  },
  {
    niche: 'Education & Certifications',
    monetizationModels: ['EdTech Affiliate', 'Course Sales', 'AdSense Education'],
    indicativeRangeInr: [18, 95],
    indicativeRangeUsd: [0.8, 5.5],
    patterns: [/\b(course|certification|bootcamp|mba|degree|coaching|syllabus|exam|tuition|training)\b/i],
  },
  {
    niche: 'Construction & Real Estate',
    monetizationModels: ['B2B Lead Generation', 'Contractor Marketplace', 'Affiliate'],
    indicativeRangeInr: [25, 140],
    indicativeRangeUsd: [1.2, 7.5],
    patterns: [/\b(construction|contractor|architect|interior|cement|steel|real estate|property|builder|plot|villa)\b/i],
  },
  {
    niche: 'Technology & AI Tools',
    monetizationModels: ['Software Affiliate', 'AdSense Tech', 'Sponsorships'],
    indicativeRangeInr: [20, 110],
    indicativeRangeUsd: [0.9, 6.0],
    patterns: [/\b(ai|llm|vpn|antivirus|cybersecurity|seo|wordpress|shopify|laptop|developer|analytics)\b/i],
  },
];

export function matchMonetizationNiche(
  keyword: string,
  currency: string,
): {
  niche: string;
  models: string[];
  indicativeCpc: number | null;
  provenanceOrigin: DataOrigin;
  confidence: ConfidenceLevel;
  note: string;
} {
  for (const bench of NICHE_BENCHMARKS) {
    if (bench.patterns.some((p) => p.test(keyword))) {
      const range =
        currency === 'INR' ? bench.indicativeRangeInr : bench.indicativeRangeUsd;
      const midpoint = Number(((range[0] + range[1]) / 2).toFixed(2));
      return {
        niche: bench.niche,
        models: bench.monetizationModels,
        indicativeCpc: midpoint,
        provenanceOrigin: 'estimated',
        confidence: 'low',
        note: `Indicative ${bench.niche} niche benchmark (${currency} ${range[0]}–${range[1]}); not a live Google Ads bid. CPC differs from AdSense RPM and actual revenue.`,
      };
    }
  }
  return {
    niche: 'General / Informational',
    models: ['Display Ads (AdSense)', 'Informational Funnel'],
    indicativeCpc: null,
    provenanceOrigin: 'unavailable',
    confidence: 'insufficient',
    note: 'No CPC provider connected and query does not match high-CPC niche benchmarks.',
  };
}
