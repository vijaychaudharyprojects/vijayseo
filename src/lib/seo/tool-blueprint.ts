import type { SearchIntent } from './scoring';

export interface ToolWebsiteBlueprint {
  archetype: string;
  suggestedSlug: string;
  recommendedTitle: string;
  coreFeatures: string[];
  recommendedStack: string;
  seoStructure: string[];
  monetizationStrategy: string[];
}

export function buildToolWebsiteBlueprint(
  keyword: string,
  niche: string,
  intent: SearchIntent,
): ToolWebsiteBlueprint {
  const clean = keyword.trim().toLowerCase();
  const slugBase = clean
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 56);
  const suggestedSlug = `/${slugBase || 'online-tool'}`;

  const titleCase = keyword
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  if (/\b(convert|converter|to jpg|to png|to webp|to pdf|to svg|to mp3|to mp4|to word|to text)\b|変換|konverter|convertisseur|convertidor/i.test(clean)) {
    return {
      archetype: 'File & Format Converter Web Tool',
      suggestedSlug,
      recommendedTitle: `${titleCase} — Free, Fast & Private Online Tool`,
      coreFeatures: [
        'Drag-and-drop single & batch file upload right above the fold',
        '100% browser-side processing (Canvas API / WebAssembly) for instant speed & zero server cost',
        'Output quality / size / format controls with real-time before-and-after preview',
        'One-click individual download + Download All as ZIP for multi-file batches',
      ],
      recommendedStack:
        'Astro / React + HTML5 Canvas or WebAssembly (ffmpeg.wasm / squoosh / pdf-lib) hosted on Cloudflare Workers/Pages ($0 compute for client-side conversions).',
      seoStructure: [
        'Place the working upload & conversion box immediately at the top (zero scroll)',
        'Add 3-step "How it works" + supported formats table + privacy guarantee below the widget',
        'Include SoftwareApplication + FAQPage JSON-LD schema for rich snippets',
        'Interlink sibling format pages (e.g. PNG to WebP, WebP to JPG, Image Compressor) as a topical cluster',
      ],
      monetizationStrategy: [
        'Display Ads (AdSense) placed cleanly below the download button & in the FAQ section',
        'Freemium Pro tier for large batch sizes (50+ files) or API automation',
        'Contextual software affiliate links (e.g. cloud storage, design tools) for pro workflows',
      ],
    };
  }

  if (/\b(calculator|calc|emi|bmi|age|percentage|gst|tax|roi)\b|計算|rechner|calculatrice|calculadora/i.test(clean)) {
    return {
      archetype: 'Interactive Calculator Web Tool',
      suggestedSlug,
      recommendedTitle: `${titleCase} — Instant Results & Breakdown`,
      coreFeatures: [
        'Real-time sliders & numeric inputs that recalculate instantly without page reloads',
        'Clear formula breakdown, visual chart/amortization table, and copy/share result button',
        'Country/currency presets (e.g. INR, USD, EUR) and 1-click sample preset values',
        'Printable summary or CSV/PDF export for finance & tax calculators',
      ],
      recommendedStack:
        'Static-first Astro island + React/TypeScript + SVG charts on Cloudflare Pages/Workers (sub-50ms TTFB worldwide).',
      seoStructure: [
        'Interactive calculator widget above the fold with pre-filled example values',
        'Show exact formula & worked examples below the fold so Google indexes clear E-E-A-T explanations',
        'Add WebApplication + FAQPage JSON-LD schema and interlink related calculators',
      ],
      monetizationStrategy: [
        'High-RPM Finance/Business affiliate offers (loans, tax filing, brokerage, SaaS) matched to result tier',
        'Clean AdSense banner below the result summary card',
      ],
    };
  }

  if (/\b(generator|maker|builder|creator|qr|password|invoice|resume|schema|meta)\b|ジェネレーター|作成/i.test(clean)) {
    return {
      archetype: 'Live Generator & Builder Tool',
      suggestedSlug,
      recommendedTitle: `${titleCase} — Create & Export Instantly`,
      coreFeatures: [
        'Live side-by-side editor & instant visual preview as the user types or toggles options',
        'Pre-built templates / presets so first-time users get a working output in 1 click',
        'Multi-format export (Copy Code, PNG/WebP/SVG, or PDF download)',
        'LocalStorage auto-save so users do not lose their work on refresh',
      ],
      recommendedStack:
        'React interactive builder island + Astro SEO landing pages + Cloudflare D1/KV optional share-link storage.',
      seoStructure: [
        'Default template loaded on page load so users see immediate utility',
        'Dedicated landing pages per template/use-case variant to capture long-tail -use traffic',
        'Include SoftwareApplication + HowTo/FAQ structured data',
      ],
      monetizationStrategy: [
        'Freemium watermark-free HD export or custom branding templates',
        'Contextual SaaS / hosting / design platform affiliates + non-blocking display ads',
      ],
    };
  }

  if (/\b(checker|validator|tester|analyzer|audit|finder|detector|counter|compare)\b/i.test(clean)) {
    return {
      archetype: 'Analyzer & Checker Diagnostic Tool',
      suggestedSlug,
      recommendedTitle: `${titleCase} — Free Live Check & Report`,
      coreFeatures: [
        'Single input box with validation + "Try Example" button for frictionless first run',
        'Structured Pass / Warning / Fail scorecard with clear copyable fixes',
        'Bulk check mode (up to 10–25 items) + CSV/JSON export',
        'Edge API execution with KV caching to keep lookups fast and rate-limit safe',
      ],
      recommendedStack:
        'Astro SSR + Cloudflare Workers API routes + KV response caching + D1 history snapshots.',
      seoStructure: [
        'Keep input bar at the very top with clear sample link',
        'Document what each check tests and how to fix common errors below the tool',
        'Cross-link complementary checkers (e.g. Domain Age -> Tech Stack -> Site Audit)',
      ],
      monetizationStrategy: [
        'B2B SaaS / hosting / security affiliate recommendations tied directly to failed checks',
        'Pro API / higher bulk quota tier + clean display ads',
      ],
    };
  }

  if (/\b(compress|compressor|resize|resizer|crop|remove|edit|editor|minifier|formatter)\b/i.test(clean)) {
    return {
      archetype: 'Browser-Side Optimizer & Editor Tool',
      suggestedSlug,
      recommendedTitle: `${titleCase} — Fast Online Optimization`,
      coreFeatures: [
        'Instant before/after size comparison badge (% saved) and zoom preview',
        'Preset target sizes (e.g. under 50KB, 100KB, social dimensions) + custom slider',
        'Client-side Web Worker processing so UI stays smooth on large files',
        'Zero-signup instant download',
      ],
      recommendedStack:
        'Astro + React + Web Workers / Canvas / WASM codecs deployed on Cloudflare edge.',
      seoStructure: [
        'Create dedicated pages for high-intent constraints (e.g. "compress jpg to 50kb")',
        'Embed interactive optimizer at top + FAQ schema + comparison table below',
      ],
      monetizationStrategy: [
        'Display ads around download confirmation + Pro batch desktop/cloud upgrade',
      ],
    };
  }

  return {
    archetype:
      intent === 'Use / Tool'
        ? 'Single-Purpose Online Utility Tool'
        : `${niche} Resource & Interactive Tool Hub`,
    suggestedSlug,
    recommendedTitle: `${titleCase} — Interactive Tool & Action Guide`,
    coreFeatures: [
      'Solve the user intent immediately above the fold (interactive widget, template, or checklist)',
      'Provide a 1-click copy/export action (CSV, PDF, or checklist) for practical utility',
      'Include country/currency localization where relevant',
      'Keep UI mobile-first with < 1.5s LCP for strong Core Web Vitals',
    ],
    recommendedStack:
      'Astro (fast HTML shell) + React interactive island + Cloudflare Workers/KV/D1 when persistence or edge APIs are needed.',
    seoStructure: [
      'Match search intent directly in H1, title, and first screen',
      'Add FAQPage + SoftwareApplication / Article schema + clear internal cluster links',
      'Target long-tail variations with dedicated sub-pages rather than one bloated page',
    ],
    monetizationStrategy: [
      'Combine contextual affiliate links/CTAs with clean AdSense placement below main output',
      'Add lead capture or free mini-tool funnel into a paid SaaS or service offering',
    ],
  };
}
