# VijaySEO — All-in-One SEO Research & Intelligence Platform

Personal, modular SEO research and technical intelligence workspace built with **Astro 7**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Cloudflare Workers** (`@astrojs/cloudflare` + `cloudflare.config.ts`).

> **Current Status:** All 17 SEO workspace modules, Cloudflare D1 schema/auto-migration, KV response caching, high-contrast dark & light accessibility themes, optional passphrase workspace lock, Google Search Console OAuth endpoints, and CSV/JSON/Print reporting are implemented.

## Key Principles

- **Zero Fabricated Metrics:** Never invents traffic counts, search volumes, CPC, or backlink numbers.
- **Explicit Data Provenance:** Separates `Actual Provider Data`, `First-Party Verified`, `Public Signal`, `Estimated`, and `Unavailable` with clear confidence labels.
- **High-Contrast Accessibility:** Tuned WCAG-friendly dark (`#070B14`) and light (`#EEF2F7` / `#FFFFFF`) themes with clear focus rings and semantic badges.
- **India / INR Defaults:** Market defaults initialize to India (`IN`), `INR (₹)`, and `google.co.in`, configurable across global markets.
- **Security First:** Strict URL/SSRF validation blocks `localhost`, private RFC1918/CGNAT/link-local IPs, metadata hosts, and non-HTTP(S) schemes on every request and redirect hop. API secrets stay strictly on the server.

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Free & Optional Paid Data Sources](docs/DATA_SOURCES.md)
- [Implementation Roadmap](docs/ROADMAP.md)
- [D1 SQL Schema Migration](migrations/0001_initial_schema.sql)

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional: copy `.dev.vars.example` to `.dev.vars` to set local environment secrets (all free tools work out-of-the-box without paid keys, and keys can also be configured in `/settings`).
3. Generate Astro & Cloudflare types:
   ```bash
   npx astro sync
   ```
4. Run local dev server (Astro + `workerd` runtime with simulated D1 & KV):
   ```bash
   npm run dev
   ```
5. Run unit tests, typecheck, and production build:
   ```bash
   npm test
   npm run build
   ```

## Implemented Modules (All 17 Routes)

- **Free Public-Signal Modules (Zero Paid Keys Required):**
  - `Overview` (`/`) — Quick SEO Research launcher, live D1 stats, recent activity, saved projects, and provider readiness
  - `Domain Analyzer` (`/domain`) — RDAP registration age, DoH DNS records, HTTP/redirect chain, metadata, robots/sitemap, and detected vs possible tech stack
  - `Domain Age Checker` (`/domain-age`) — Single & bulk (up to 25) RDAP domain age lookup with CSV import/export (supports `.in` via NIXI, `.com/.net` via Verisign, and `rdap.org`)
  - `Technology Checker` (`/tech-stack`) — Evidence-backed CMS, framework, CDN, server, analytics, ad, and security detection
  - `Keyword Research` (`/keywords`), `Keyword Difficulty Finder` (`/keyword-difficulty`), `High CPC Finder` (`/high-cpc`) — Google/Bing autocomplete expansion, CSV import for exact volumes/CPCs, transparent 0–100 Opportunity Score breakdown, niche monetization benchmarks, and CPC vs RPM disclaimers
  - `Competitor Analysis` (`/competitors`) & `Keyword Gap` (`/keyword-gap`) — Side-by-side domain health/stack/content comparisons and CSV/live-topic keyword gap discovery
  - `SEO Site Audit` (`/audit`) — Polite `robots.txt`-respecting multi-page crawl, broken link sampling, duplicate tag checks, JSON-LD/OG/on-page checks, and Google PageSpeed Insights v5 Core Web Vitals
  - `Bulk Tools` (`/bulk`) — Batch runner with progress tracking & CSV export for Domain Age, HTTP Status, Redirects, Tech Stack, Title/Meta Audit, Broken Links, and Keyword Scoring
  - `Saved Projects` (`/projects`) & `Reports` (`/reports`) — D1 relational project & saved keyword management, snapshot reopening, CSV/JSON downloads, and print-to-PDF reports
  - `API Settings` (`/settings`) — High-contrast theme toggle, India/INR defaults, KV TTL config, D1 workspace passphrase lock (`/login`), and masked server-side API credential management

- **Optional Credentialed / OAuth Modules (Graceful Fallbacks Included):**
  - `Traffic Checker` (`/traffic`) — Connects to Traffic Intelligence API or displays explicit `"Traffic intelligence data unavailable."` + public signal snapshot
  - `SERP Analyzer` (`/serp`) — Connects to SERP API (`SERP_API_KEY`) or inspects up to 10 pasted ranking URLs live without aggressive scraping
  - `Backlink Checker` (`/backlinks`) — Connects to Backlink API (`BACKLINK_API_KEY`) or analyzes imported backlink CSV datasets with clear limitation notices
  - `Google Search Console OAuth` (`/api/gsc/*`) — First-party verified queries, pages, clicks, impressions, CTR, and position for authorized properties
