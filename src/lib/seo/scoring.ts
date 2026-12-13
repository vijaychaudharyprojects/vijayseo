import { resolveMarketPreset } from '../config/defaults';
import type { ConfidenceLevel, DataOrigin } from '../types/seo';

export type SearchIntent =
  | 'Informational'
  | 'Commercial'
  | 'Transactional'
  | 'Navigational'
  | 'Use / Tool';

export type KeywordCategory =
  | 'related'
  | 'long_tail'
  | 'question'
  | 'comparison'
  | 'commercial'
  | 'informational'
  | 'transactional'
  | 'local'
  | 'tool_use'
  | 'navigational';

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

export interface DifficultyFactor {
  name: string;
  impact: 'increases_kd' | 'lowers_kd' | 'neutral';
  delta: number;
  explanation: string;
}

export interface DifficultyEstimateResult {
  difficulty: number;
  label: 'Very Easy' | 'Easy' | 'Medium' | 'Hard';
  isPreliminary: boolean;
  note: string;
  factors: DifficultyFactor[];
}

const TOOL_USE_REGEX =
  /\b(converter|convert|calculator|calculate|calc|generator|generate|compressor|compress|resizer|resize|formatter|validator|checker|counter|editor|maker|builder|downloader|extractor|merger|splitter|cropper|remover|minifier|beautifier|encoder|decoder|viewer|compiler|tester|simulator|transcriber|translator|optimizer|upscaler|watermark|to jpg|to png|to webp|to pdf|to svg|to mp3|to mp4|to word|to excel|to text|online tool|free tool)\b|(?:変換|計算|ジェネレーター|作成|圧縮|ダウンロード|無料ツール|コンバーター)|(?:konverter|umwandler|rechner|kompressor|komprimieren)|(?:convertisseur|calculatrice|générateur|compresseur)|(?:convertidor|calculadora|generador|compresor)/i;

export function classifyKeywordIntent(keyword: string): {
  intent: SearchIntent;
  category: KeywordCategory;
  commercialIntentScore: number;
} {
  const k = keyword.toLowerCase().trim();
  const words = k.split(/\s+/).filter(Boolean);

  const isQuestion =
    /^(how|what|why|when|where|which|who|can|does|is|are|should|will|wie|was|warum|comment|pourquoi|como|cómo|que|qué|kaise|kya|kyon)\b/.test(
      k,
    ) ||
    /\b(how to|what is|why does|step by step|tutorial|guide)\b/.test(k) ||
    /(とは|やり方|方法|なぜ)/.test(k);

  const isComparison =
    /\b(vs|versus|or|alternative|alternatives|compare|comparison|vergleich|alternativen|comparatif)\b/.test(
      k,
    ) || /(比較|違い)/.test(k);

  const isTransactional =
    /\b(buy|price|pricing|cost|discount|coupon|deal|hire|quote|book|order|subscribe|free trial|demo|plan|plans|kaufen|preis|tarif|acheter|prix|comprar|precio)\b/.test(
      k,
    ) || /(料金|価格|購入|格安|割引)/.test(k);

  const isToolUse = TOOL_USE_REGEX.test(k);

  const isNavigational =
    /\b(login|sign in|signin|official site|official website|portal|dashboard|log in|anmelden)\b/.test(
      k,
    ) || /(ログイン|公式サイト)/.test(k);

  const isLocal =
    /\b(near me|in india|india|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|pune|uk|usa|us|germany|deutschland|japan|tokyo|france|paris|canada|australia|singapore|dubai|uae|brazil)\b/.test(
      k,
    );

  const isCommercial =
    /\b(best|top|review|reviews|software|platform|crm|erp|hosting|agency|service|services|insurance|loan|credit card|course|certification|beste|meilleur|mejor|おすすめ|人気)\b/.test(
      k,
    );

  let intent: SearchIntent = 'Informational';
  let category: KeywordCategory = words.length >= 4 ? 'long_tail' : 'related';
  let commercialIntentScore = 24;

  if (isTransactional) {
    intent = 'Transactional';
    category = isLocal ? 'local' : 'transactional';
    commercialIntentScore = 88;
  } else if (isToolUse && !/\b(best|top|review|reviews)\b/.test(k)) {
    intent = 'Use / Tool';
    category = 'tool_use';
    commercialIntentScore = 68;
  } else if (isComparison) {
    intent = 'Commercial';
    category = 'comparison';
    commercialIntentScore = 76;
  } else if (isCommercial) {
    intent = 'Commercial';
    category = isLocal ? 'local' : isToolUse ? 'tool_use' : 'commercial';
    commercialIntentScore = 72;
  } else if (isNavigational) {
    intent = 'Navigational';
    category = 'navigational';
    commercialIntentScore = 40;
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
    commercialIntentScore = 36;
  }

  return { intent, category, commercialIntentScore };
}

export function estimatePreliminaryDifficulty(
  keyword: string,
  serpOverrideScore?: number | null,
  options?: { countryCode?: string },
): DifficultyEstimateResult {
  if (typeof serpOverrideScore === 'number' && !Number.isNaN(serpOverrideScore)) {
    const clamped = Math.max(0, Math.min(100, Math.round(serpOverrideScore)));
    const label =
      clamped <= 24 ? 'Very Easy' : clamped <= 44 ? 'Easy' : clamped <= 69 ? 'Medium' : 'Hard';
    return {
      difficulty: clamped,
      label,
      isPreliminary: false,
      note: 'Calculated from live/imported SERP competition signals.',
      factors: [
        {
          name: 'SERP Authority & Page Strength',
          impact: clamped >= 50 ? 'increases_kd' : 'lowers_kd',
          delta: clamped - 50,
          explanation: `Derived directly from top-ranking SERP results (${clamped}/100 competition).`,
        },
      ],
    };
  }

  const clean = keyword.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const { intent } = classifyKeywordIntent(clean);
  const factors: DifficultyFactor[] = [];

  let base = 52;

  // 1. Word specificity
  let lengthDelta = 0;
  let lengthNote = '3-word mid-tail query sits near baseline competition.';
  if (words.length >= 6) {
    lengthDelta = -22;
    lengthNote = '6+ word ultra-specific long-tail reduces direct SERP competition.';
  } else if (words.length === 5) {
    lengthDelta = -16;
    lengthNote = '5-word long-tail phrase narrows intent and eases ranking.';
  } else if (words.length === 4) {
    lengthDelta = -10;
    lengthNote = '4-word phrase typically targets a more specific sub-topic.';
  } else if (words.length <= 2) {
    lengthDelta = 18;
    lengthNote = '1–2 word head term faces broad, entrenched authority domains.';
  }
  base += lengthDelta;
  factors.push({
    name: 'Query Specificity & Word Count',
    impact: lengthDelta > 0 ? 'increases_kd' : lengthDelta < 0 ? 'lowers_kd' : 'neutral',
    delta: lengthDelta,
    explanation: lengthNote,
  });

  // 2. Intent & commercial competition
  let intentDelta = 0;
  let intentNote = 'Informational query carries moderate organic competition.';
  if (intent === 'Transactional') {
    intentDelta = 12;
    intentNote = 'Transactional buying keywords attract aggressive SaaS & affiliate competition.';
  } else if (intent === 'Commercial') {
    intentDelta = 7;
    intentNote = 'Commercial comparison keywords attract curated editorial review sites.';
  } else if (intent === 'Use / Tool') {
    intentDelta = words.length <= 3 ? 10 : 3;
    intentNote =
      words.length <= 3
        ? 'Short utility/converter head terms face established tool platforms (e.g. Adobe, Canva, Convertio).'
        : 'Niche multi-word tool query faces narrower competition than broad converter head terms.';
  } else if (/^(how|what|why|wie|was|comment|como)\b/i.test(clean)) {
    intentDelta = -6;
    intentNote = 'Question-style informational query is often easier to win with focused guides.';
  }
  base += intentDelta;
  factors.push({
    name: 'Intent & SERP Saturation',
    impact: intentDelta > 0 ? 'increases_kd' : intentDelta < 0 ? 'lowers_kd' : 'neutral',
    delta: intentDelta,
    explanation: intentNote,
  });

  // 3. Long-tail / technical / format modifiers
  let modDelta = 0;
  if (
    /\b(2025|2026|2027|for beginners|step by step|example|template|checklist|without losing quality|batch|bulk|offline|under \d+kb|under \d+mb)\b/i.test(
      clean,
    )
  ) {
    modDelta = -8;
    base += modDelta;
    factors.push({
      name: 'Niche Constraint Modifiers',
      impact: 'lowers_kd',
      delta: modDelta,
      explanation: 'Specific constraints (bulk, size limit, year, beginners, template) weaken big-brand pages.',
    });
  }

  // 4. Country market competition baseline
  const cc = (options?.countryCode ?? 'IN').toUpperCase();
  let marketDelta = 0;
  if (cc === 'US' || cc === 'GB') {
    marketDelta = 4;
    base += marketDelta;
  } else if (cc !== 'IN' && cc !== 'CA' && cc !== 'AU') {
    marketDelta = -3;
    base += marketDelta;
  }
  factors.push({
    name: `Regional Market Factor (${cc})`,
    impact: marketDelta > 0 ? 'increases_kd' : marketDelta < 0 ? 'lowers_kd' : 'neutral',
    delta: marketDelta,
    explanation:
      marketDelta > 0
        ? `${cc} English SERPs have higher global publisher density.`
        : marketDelta < 0
          ? `Localized ${cc} SERPs often have lower domain saturation than US English head terms.`
          : `Standard regional competition baseline for ${cc}.`,
  });

  const difficulty = Math.max(8, Math.min(95, base));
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
    note: 'Preliminary organic difficulty estimate (specificity, tool saturation, intent & market); run Live SERP KD Check for page-level verification.',
    factors,
  };
}

export function calculateOpportunityScore(input: {
  keyword: string;
  searchVolume: number | null;
  autocompleteSignalScore?: number | null;
  cpc: number | null;
  currency: string;
  countryCode?: string;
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
    demandScore = Math.min(100, Math.round(Math.log10(Math.max(10, input.searchVolume)) * 22));
    demandExplanation = `Actual/imported monthly search volume (${input.searchVolume.toLocaleString()}) scored on log10 demand curve.`;
  } else if (typeof input.autocompleteSignalScore === 'number') {
    demandScore = Math.max(20, Math.min(92, Math.round(input.autocompleteSignalScore)));
    demandExplanation = `Estimated demand signal (${demandScore}/100) from Google/Bing/DDG autocomplete prominence & multi-query coverage (not raw Google Ads volume).`;
  }

  // 2. Organic Difficulty Inverse Factor (30%)
  const difficultyInverse = Math.max(0, Math.min(100, 100 - input.seoDifficulty));
  const difficultyExplanation = input.isDifficultyPreliminary
    ? `Inverse of preliminary organic difficulty (${input.seoDifficulty}/100).`
    : `Inverse of SERP-verified organic difficulty (${input.seoDifficulty}/100).`;

  // 3. Commercial Value & CPC Factor (20%)
  let commercialScore = input.commercialIntentScore;
  let commercialExplanation = `Intent & monetization score ${input.commercialIntentScore}/100 (${input.intent}).`;
  if (typeof input.cpc === 'number' && input.cpc > 0) {
    const market = resolveMarketPreset(input.countryCode ?? (input.currency === 'INR' ? 'IN' : 'US'));
    const usdEquivalent = input.cpc / (market.fxFromUsd || 1);
    const cpcBoost = Math.min(100, Math.round(usdEquivalent * 18));
    commercialScore = Math.round(input.commercialIntentScore * 0.55 + cpcBoost * 0.45);
    commercialExplanation = `Combined intent (${input.commercialIntentScore}/100) and indicative CPC (${input.currency} ${input.cpc.toFixed(2)}).`;
  }

  // 4. SERP Competition / Ranking Opportunity Factor (20%)
  let serpScore = 45;
  let serpExplanation =
    'Preliminary ranking opportunity (live SERP competition not yet fetched).';
  if (input.hasSerpData) {
    const weakSpots = input.serpWeakSpotsCount ?? 0;
    serpScore = Math.min(100, 35 + weakSpots * 15);
    serpExplanation = `${weakSpots} potentially beatable SERP signal(s) (forums, thin pages, or Q&A results).`;
  } else if (input.intent === 'Use / Tool' && input.keyword.trim().split(/\s+/).length >= 3) {
    serpScore = 64;
    serpExplanation = 'Interactive tool queries retain high engagement when solved above the fold.';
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
  rpmTier: 'Very High' | 'High' | 'Medium' | 'Standard';
  monetizationModels: string[];
  /** US-calibrated baseline CPC range in USD before country multiplier & FX */
  usRangeUsd: [number, number];
  patterns: RegExp[];
}

export const NICHE_BENCHMARKS: NicheCpcBenchmark[] = [
  {
    niche: 'Insurance',
    rpmTier: 'Very High',
    monetizationModels: ['Lead Generation', 'Insurance Affiliate', 'AdSense High-Tier'],
    usRangeUsd: [3.2, 18.0],
    patterns: [
      /\b(insurance|policy|claim|term plan|health cover|car insurance|life cover|premium|versicherung|assurance|保険)\b/i,
    ],
  },
  {
    niche: 'Legal & Compliance',
    rpmTier: 'Very High',
    monetizationModels: ['Lead Generation', 'Legal Directory Referral', 'AdSense Legal'],
    usRangeUsd: [3.0, 16.0],
    patterns: [
      /\b(lawyer|attorney|legal|lawsuit|divorce|accident claim|trademark|patent|llc|incorporate|compliance|gdpr)\b/i,
    ],
  },
  {
    niche: 'Finance, Loans & Tax',
    rpmTier: 'Very High',
    monetizationModels: ['Credit/Loan Affiliate', 'Brokerage CPA', 'AdSense Finance'],
    usRangeUsd: [2.2, 13.5],
    patterns: [
      /\b(loan|emi|mortgage|credit card|demat|mutual fund|trading|broker|bank|tax|gst|itr|accounting|investment|crypto|sip|forex|hypothek|kredit|ローン|投資)\b/i,
    ],
  },
  {
    niche: 'SaaS & Cloud Software',
    rpmTier: 'Very High',
    monetizationModels: ['SaaS Recurring Affiliate', 'B2B Lead Gen', 'Product Comparison'],
    usRangeUsd: [2.4, 14.0],
    patterns: [
      /\b(crm|erp|saas|software|cloud|api|automation|payroll|hris|billing|invoice|helpdesk|project management|workflow|b2b)\b/i,
    ],
  },
  {
    niche: 'Cybersecurity & VPN',
    rpmTier: 'High',
    monetizationModels: ['VPN / Security Affiliate', 'SaaS Trials', 'AdSense Tech'],
    usRangeUsd: [1.8, 9.5],
    patterns: [/\b(vpn|antivirus|cybersecurity|firewall|malware|password manager|proxy|encryption|ssl)\b/i],
  },
  {
    niche: 'Web Hosting & Domains',
    rpmTier: 'High',
    monetizationModels: ['Hosting Affiliate CPA', 'Domain Registrar Referral', 'SaaS Upsell'],
    usRangeUsd: [1.6, 8.5],
    patterns: [/\b(hosting|vps|dedicated server|domain|cloudflare|cdn|registrar|cpanel|wordpress hosting|cloud server)\b/i],
  },
  {
    niche: 'Digital Marketing & SEO',
    rpmTier: 'High',
    monetizationModels: ['SEO Tool Affiliate', 'Agency Lead Gen', 'AdSense Marketing'],
    usRangeUsd: [1.5, 7.8],
    patterns: [/\b(seo|backlink|keyword|serp|semrush|ahrefs|adsense|affiliate|ppc|email marketing|analytics|copywriting)\b/i],
  },
  {
    niche: 'Healthcare & Medical',
    rpmTier: 'High',
    monetizationModels: ['Telehealth Affiliate', 'Clinic Lead Gen', 'AdSense Health'],
    usRangeUsd: [1.4, 7.2],
    patterns: [/\b(clinic|doctor|dentist|therapy|supplement|nutrition|dermatology|surgery|hospital|health|medical|wellness|bmi)\b/i],
  },
  {
    niche: 'Construction & Real Estate',
    rpmTier: 'High',
    monetizationModels: ['B2B Lead Generation', 'Broker Referral', 'AdSense Property'],
    usRangeUsd: [1.3, 7.0],
    patterns: [/\b(construction|contractor|architect|interior|cement|steel|real estate|property|builder|plot|villa|rent|apartment|immobilien|不動産)\b/i],
  },
  {
    niche: 'Education & Certifications',
    rpmTier: 'High',
    monetizationModels: ['EdTech Affiliate', 'Course Sales', 'AdSense Education'],
    usRangeUsd: [1.0, 5.5],
    patterns: [/\b(course|certification|bootcamp|mba|degree|coaching|syllabus|exam|tuition|training|university|scholarship|study)\b/i],
  },
  {
    niche: 'AI & Developer Tools',
    rpmTier: 'High',
    monetizationModels: ['AI SaaS Affiliate', 'API Credits', 'Pro Subscriptions'],
    usRangeUsd: [1.1, 5.8],
    patterns: [/\b(ai|llm|chatgpt|gemini|claude|prompt|developer|github|react|python|typescript|docker|shopify|wordpress)\b/i],
  },
  {
    niche: 'E-Commerce & Retail',
    rpmTier: 'Medium',
    monetizationModels: ['Amazon/Product Affiliate', 'Shopify App Affiliate', 'Display Ads'],
    usRangeUsd: [0.7, 3.8],
    patterns: [/\b(ecommerce|dropshipping|amazon|flipkart|store|shop|wholesale|supplier|product|buy|discount|coupon)\b/i],
  },
  {
    niche: 'Online Utilities & Converters',
    rpmTier: 'High',
    monetizationModels: ['High-RPM Display Ads (AdSense)', 'Freemium Batch Pro', 'Desktop/API Upsell'],
    usRangeUsd: [0.55, 2.8],
    patterns: [
      /\b(jpg|jpeg|png|webp|svg|avif|heic|pdf|mp3|mp4|gif|json|csv|xml|qr|base64|converter|convert|compress|compressor|resize|resizer|calculator|generator|formatter|checker|downloader|editor|counter|merge|split|crop|remove background|tool|tools|konverter|rechner|変換|計算)\b/i,
    ],
  },
  {
    niche: 'Travel & Visas',
    rpmTier: 'Medium',
    monetizationModels: ['Booking Affiliate', 'Travel Insurance', 'Display Ads'],
    usRangeUsd: [0.65, 3.4],
    patterns: [/\b(flight|hotel|visa|passport|resort|tour|itinerary|booking|travel|airline|vacation|trip)\b/i],
  },
  {
    niche: 'Automotive & EV',
    rpmTier: 'Medium',
    monetizationModels: ['Dealer Lead Gen', 'Auto Insurance', 'Display Ads'],
    usRangeUsd: [0.75, 4.0],
    patterns: [/\b(car|bike|scooter|ev|electric vehicle|mileage|tyre|tire|service center|automobile|suv)\b/i],
  },
  {
    niche: 'Jobs & Career Tools',
    rpmTier: 'Medium',
    monetizationModels: ['Resume SaaS Affiliate', 'Job Board Ads', 'AdSense Careers'],
    usRangeUsd: [0.6, 3.2],
    patterns: [/\b(resume|cv|cover letter|job|jobs|salary|interview|hiring|freelance|remote work|career)\b/i],
  },
];

function roundCurrencyValue(val: number, currency: string): number {
  if (currency === 'JPY' || currency === 'KRW' || currency === 'IDR' || currency === 'VND') {
    return Math.max(1, Math.round(val));
  }
  return Number(Math.max(0.05, val).toFixed(2));
}

export function matchMonetizationNiche(
  keyword: string,
  currency: string,
  countryCode?: string,
): {
  niche: string;
  rpmTier: 'Very High' | 'High' | 'Medium' | 'Standard';
  models: string[];
  indicativeCpc: number | null;
  indicativeRange: [number, number];
  provenanceOrigin: DataOrigin;
  confidence: ConfidenceLevel;
  note: string;
} {
  const market = resolveMarketPreset(
    countryCode ?? (currency === 'INR' ? 'IN' : 'US'),
  );
  const scale = market.fxFromUsd * market.cpcTierMultiplier;

  for (const bench of NICHE_BENCHMARKS) {
    if (bench.patterns.some((p) => p.test(keyword))) {
      const low = roundCurrencyValue(bench.usRangeUsd[0] * scale, currency);
      const high = roundCurrencyValue(bench.usRangeUsd[1] * scale, currency);
      const midpoint = roundCurrencyValue((low + high) / 2, currency);
      return {
        niche: bench.niche,
        rpmTier: bench.rpmTier,
        models: bench.monetizationModels,
        indicativeCpc: midpoint,
        indicativeRange: [low, high],
        provenanceOrigin: 'estimated',
        confidence: 'low',
        note: `Estimated ${bench.niche} CPC benchmark for ${market.countryName} (${currency} ${low}–${high}); indicative niche estimate, not a live Google Ads bid.`,
      };
    }
  }

  // General Web & Display Ads baseline so users see an honest estimated baseline instead of empty cells
  const baseLow = roundCurrencyValue(0.25 * scale, currency);
  const baseHigh = roundCurrencyValue(1.15 * scale, currency);
  const baseMid = roundCurrencyValue((baseLow + baseHigh) / 2, currency);

  return {
    niche: 'General Web & Display',
    rpmTier: 'Standard',
    models: ['Display Ads (AdSense)', 'Affiliate Links', 'Lead Capture'],
    indicativeCpc: baseMid,
    indicativeRange: [baseLow, baseHigh],
    provenanceOrigin: 'estimated',
    confidence: 'low',
    note: `Baseline general-content CPC estimate for ${market.countryName} (${currency} ${baseLow}–${baseHigh}); connect a Keyword API or import CSV for exact auction bids.`,
  };
}
