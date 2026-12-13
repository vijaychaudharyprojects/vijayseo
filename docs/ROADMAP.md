# VijaySEO — Implementation Roadmap

## Phase 1: Foundation, Design System & Navigation Shell — Completed
- Astro + `@astrojs/cloudflare` + React + Tailwind CSS v4 + TypeScript + `lucide-react` + `zod`.
- `cloudflare.config.ts` (`cf/config`) with Workers Static Assets, `nodejs_compat`, observability logs/traces, D1 (`DB`), and KV (`CACHE`).
- High-contrast dark & light accessibility themes, collapsible desktop sidebar, mobile drawer, and top Quick Research bar.

## Phase 2: Domain Intelligence & Public Signal Engine — Completed
- SSRF-safe URL/Domain validator & redirect-following streaming fetcher (`url-guard.ts`, `safe-fetch.ts`).
- RDAP client (`rdap.org`, `rdap.nixiregistry.in`, `rdap.verisign.com`, `rdap.publicinterestregistry.org`) for exact domain age, registrar, dates, and nameservers (`/domain`, `/domain-age` single + bulk).
- DNS-over-HTTPS resolver (A, AAAA, CNAME, MX, NS, TXT, SOA, SPF/DMARC).
- Technology Detector separating Detected vs Possible signals (`/tech-stack`).

## Phase 3: Keyword Research & Opportunity Engine — Completed
- India (`IN` / `INR`) default workspace with global market presets.
- Google & Bing autocomplete expansion, intent classification, and Keyword Planner/Search Console CSV importer.
- Explainable 0–100 Opportunity Score with factor weights and transparent methodology.
- Low-Competition Finder (`/keyword-difficulty`) and High CPC Monetization Finder (`/high-cpc`) with explicit CPC vs RPM vs revenue disclaimers.

## Phase 4: Competitor, Traffic & SERP Intelligence — Completed
- Traffic Checker (`/traffic`) with provider adapter + honest fallback (`"Traffic intelligence data unavailable."`).
- SERP Analyzer (`/serp`) with configured SERP API adapter + live Manual SERP URL Inspector.
- Side-by-side Competitor Analysis (`/competitors`) & Keyword Gap Analysis (`/keyword-gap`).

## Phase 5: Technical SEO Audit, Backlinks & Bulk Engine — Completed
- Polite, `robots.txt`-respecting multi-page SEO crawler + Google PageSpeed Insights v5 Core Web Vitals (`/audit`).
- Backlink Checker (`/backlinks`) supporting provider API + CSV dataset import.
- Bulk SEO Tools runner (`/bulk`) with chunked live progress and CSV export across 7 batch tools.

## Phase 6: Persistence (D1/KV), Auth, GSC OAuth & Reporting — Completed
- Cloudflare D1 SQL schema (`migrations/0001_initial_schema.sql`) + automatic runtime initialization.
- KV caching layer and per-endpoint rate limiting.
- Optional HMAC-SHA256 passphrase access lock (`/login`, `/settings`).
- Google Search Console OAuth flow (`/api/gsc/*`) and D1-backed Projects (`/projects`) & Printable/CSV/JSON Reports (`/reports`).

## Phase 7: Hardening, QA & Production Deployment — Ready for Production
- Unit tests (`vitest`), typechecks (`astro check`), production build (`astro build`), and live `workerd` runtime endpoint verification.
- Production `cf deploy` and Cloudflare D1 remote provisioning (`cf d1 create vijayseo-db`, `cf d1 migrations apply`) when deploying to Cloudflare.
