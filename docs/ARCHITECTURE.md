# VijaySEO — System Architecture

## 1. Platform Overview

VijaySEO is a personal, Cloudflare-native SEO research and intelligence workspace designed to consolidate daily SEO workflows (domain inspection, technical audits, keyword opportunity discovery, competitor comparison, RDAP/DNS lookup, technology fingerprinting, and bulk URL checks) without relying on fabricated metrics.

## 2. Deployment Architecture: Cloudflare Workers + Static Assets

### Why Cloudflare Workers + Static Assets (over Legacy Pages Functions)

While the project initially considered `vijayseo.pages.dev` (Cloudflare Pages), the recommended production architecture uses **Cloudflare Workers with Static Assets** (`@astrojs/cloudflare` v15 + `cloudflare.config.ts` via `cf/config`):

1. **Unified Runtime Support**: Modern `@astrojs/cloudflare` targets Cloudflare Workers (`workerd`), supporting Astro SSR pages, API routes, and static frontend assets from one build.
2. **Native Cron & Queue Support**: Cloudflare Pages does not natively run Cron Triggers (`scheduled`) or Queue consumers inside a Pages deployment. Cloudflare Workers supports D1, KV, Queues, Cron Triggers, and Workers Logs/Traces in a single Worker.
3. **Zero-Cold-Start Edge Caching & Bindings**: Direct in-process bindings (`DB` for D1, `CACHE` for KV, `JOBS` for Queues) eliminate REST API hops.
4. **Custom Domain Flexibility**: Can be deployed to `*.workers.dev` or mapped to any custom domain; if a `*.pages.dev` static shell is ever desired separately, static assets can point to the Worker API origin.

## 3. Technology Stack

| Layer | Choice | Rationale |
| --- | --- | --- |
| **Framework** | Astro (SSR + Islands) | Fast HTML-first routing with zero JS overhead on static shells and isolated React hydration for interactive dashboards. |
| **Interactive UI** | React + TypeScript | Typed dashboard views, filterable tables, multi-step tools, and bulk batch runners. |
| **Styling** | Tailwind CSS + CSS Design Tokens | Dark-first (deep navy/charcoal) and light theme support via CSS variables (`data-theme`) and clean utility styling. |
| **Icons** | `lucide-react` | Tree-shakeable crisp vector iconography. |
| **Validation** | `zod` | Strict runtime schema validation for URLs, domains, query parameters, API payloads, and provider configs. |
| **Backend** | Cloudflare Worker (`src/pages/api/*` + custom Worker entrypoint) | Edge HTTP endpoints, SSR guards, SSRF-safe fetcher, scheduled jobs, and queue consumers. |
| **Database** | Cloudflare D1 (SQLite) | Relational storage for projects, domains, keyword lists, audits, research history, exports, and encrypted provider configs. |
| **Cache** | Cloudflare KV | TTL-based response caching for RDAP, DNS-over-HTTPS, PageSpeed, trends, and external API quotas. |
| **Async Jobs** | Cloudflare Queues (optional/scalable) | Bulk URL audits, multi-page crawls, and batch domain checks without blocking request lifecycles. |
| **Scheduled Tasks** | Cloudflare Cron Triggers | Periodic stale-cache pruning and scheduled rank/audit refreshes for saved projects. |

## 4. High-Level Request & Data Flow

```text
Browser (Astro Shell + React Islands)
  │
  ├── SSR Pages (/ , /domain, /keywords, /settings, ...)
  │     └── Access Session Guard -> Redirects to /login if auth enabled & unauthenticated
  │
  └── JSON API Endpoints (/api/*)
        ├── Input Validation (Zod) + URL/SSRF Sanitizer
        ├── Rate Limiter / Quota Guard (KV-backed)
        ├── Cache Lookup (KV -> D1 historical snapshot)
        └── Modular Provider Registry
              ├── Free/Public Adapters: RDAP, DoH DNS, HTTP Inspector, Tech Fingerprinter, PageSpeed, Autocomplete, Trends
              ├── First-Party Verified: Google Search Console OAuth
              └── Optional Paid Adapters: Google Ads Keyword Planner, SERP API, Traffic API, Backlink API
```

## 5. Data Provenance & Honesty Model

Every metric returned by VijaySEO carries explicit provenance metadata (`MetricProvenance`):

- `actual_provider`: Returned by a configured, authoritative third-party API (e.g., Google Ads API, Similarweb API, DataForSEO/Serper).
- `first_party_verified`: Retrieved via user-authorized OAuth (Google Search Console).
- `public_observable`: Directly measured from public infrastructure (RDAP registration, DNS records, HTTP status, TLS/headers, HTML tags, robots.txt, sitemap.xml).
- `estimated`: Algorithmically computed from observable signals using a documented formula (e.g., preliminary Opportunity Score or heuristic difficulty); always accompanied by `methodology` and `confidence`.
- `unavailable`: Explicitly reported when no configured provider or public source supplies the metric.

Confidence levels: `high`, `medium`, `low`, `insufficient`.

## 6. Security Architecture

1. **Public URL Protection**: Authentication middleware (`APP_ACCESS_PIN` / signed HMAC session cookie using Web Crypto `crypto.subtle` + `timingSafeEqual`) protects personal research, saved projects, and provider settings before public deployment.
2. **SSRF Prevention**: All user-supplied URLs and domains pass through a strict validator:
   - Only `http:` and `https:` schemes allowed.
   - Blocks `localhost`, `.local`, `.internal`, `.localhost`, IPv4 loopback (`127.0.0.0/8`), RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local (`169.254.0.0/16`), CGNAT (`100.64.0.0/10`), IPv6 `::1`, `fc00::/7`, `fe80::/10`.
   - Enforces redirect hop limits, response byte limits (streaming reads to respect Worker 128 MB memory limit), and strict fetch timeouts (`AbortSignal.timeout`).
3. **Secrets Isolation**: API credentials live in Cloudflare Worker secrets (`env` via `cf deploy --secrets-file` or `npx wrangler secret put`) or encrypted D1 user settings—never bundled into client JavaScript (`PUBLIC_*` is never used for credentials).
4. **Crawl Ethics**: Respects `robots.txt` directives, enforces per-domain page caps, avoids aggressive scraping, and never bypasses CAPTCHAs or anti-bot walls.

## 7. Modular Directory Layout

```text
src/
├── components/
│   ├── charts/          # Lightweight responsive SVG chart primitives
│   ├── dashboard/       # Overview dashboard interactive widgets
│   ├── layout/          # Sidebar, Topbar, ThemeToggle, AppShell
│   └── ui/              # Badges, Cards, DataTable, EmptyState, ProvenanceBadge
├── layouts/
│   └── DashboardLayout.astro
├── lib/
│   ├── config/          # Navigation registry, defaults (India/INR), provider catalog
│   ├── providers/       # Modular adapters (RDAP, DNS, Tech, PageSpeed, GSC, etc.)
│   ├── security/        # URL sanitizer, SSRF guard, Web Crypto auth helpers
│   ├── seo/             # Scoring formulas (Opportunity Score, Audit Score)
│   └── types/           # Shared TypeScript interfaces & Zod schemas
├── pages/
│   ├── api/             # Worker API routes (/api/health, /api/dashboard/summary, ...)
│   ├── index.astro      # Overview dashboard
│   └── ...              # 17 modular SEO tool routes
└── styles/
    └── global.css       # Tailwind v4 + Dark/Light CSS design tokens
```
