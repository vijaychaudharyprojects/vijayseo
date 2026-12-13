# VijaySEO — Free & Optional Paid Data Sources

VijaySEO never invents metrics when authoritative data is unavailable. Each data source is wrapped in a modular provider adapter with explicit status, rate-limit protection, caching, and source attribution.

## 1. Free & Publicly Observable Data Sources (No Paid Key Required)

| Capability | Source / Mechanism | Cost / Limits | Provenance & Caveats |
| --- | --- | --- | --- |
| **Domain Registration & Age** | Public RDAP (`rdap.org` bootstrap + registry RDAP servers like Verisign, PIR, INRegistry) | Free, rate-limited per registry | `public_observable` (High confidence when unredacted; reports unavailable if privacy-redacted or registry unsupported). |
| **DNS Records** | DNS-over-HTTPS (`cloudflare-dns.com/dns-query` / `dns.google/resolve`) | Free, fast | `public_observable` (A, AAAA, MX, NS, TXT, CNAME, SOA, DMARC/SPF inspection). |
| **HTTP, Redirects & TLS** | Direct edge `fetch()` with manual redirect tracing | Free, edge-native | `public_observable` (Final status, redirect hop chain, response time, security headers). |
| **Technology Fingerprinting** | HTTP header + HTML meta/script/DOM signature matching | Free | `public_observable` (`Detected` for unambiguous headers/generators vs `Possible` for heuristic script matches). |
| **On-Page Technical Audit** | Public HTML/CSS parser + `robots.txt` + `sitemap.xml` fetcher | Free (capped pages/domain) | `public_observable` (Respects `robots.txt`; never represented as a Google ranking guarantee). |
| **Core Web Vitals & Lighthouse** | Google PageSpeed Insights API v5 | Free (works keyless with tight IP quota; free Google API key recommended) | `actual_provider` (Lab + CrUX field data where URL has Chrome UX volume). |
| **Keyword Suggestions** | Google Autocomplete & Bing Autosuggest public suggestion endpoints + phrase/question expansion | Free, rate-limited | `public_observable` for suggestion text ONLY. Never converted into fake search volume. |
| **Relative Search Interest** | Google Trends / CSV import | Free (Trends API unofficial or user CSV import) | `estimated` / relative 0–100 index only, never raw search volume. |
| **First-Party Site Performance** | Google Search Console OAuth (`webmasters.readonly`) | Free for verified owned properties | `first_party_verified` (Actual clicks, impressions, CTR, average position for owned sites only). |

## 2. Optional Paid / Credentialed Provider Adapters (Plug-in via API Settings)

| Capability | Supported Provider Options | Why Optional | When Missing |
| --- | --- | --- | --- |
| **Search Volume, CPC & Paid Competition** | Google Ads Keyword Planner API, DataForSEO Keywords Data, Keywords Everywhere API | Requires Google Ads account spend or paid API credits | Metrics display as `Estimated` (only when user imports CSV or heuristic model applies with `Low` confidence) or `Unavailable` with clear setup CTA. |
| **Live SERP Results & Features** | Serper.dev, SerpApi, DataForSEO SERP API, ValueSERP | Search engines block automated scraping and enforce CAPTCHAs | Displays "SERP API not configured" + supports **Manual SERP URL/JSON Import** for competitive checks. |
| **Competitor Traffic & Top Pages** | Similarweb API, DataForSEO Labs, Semrush/Ahrefs Enterprise APIs | High commercial API cost | Displays `"Traffic intelligence data unavailable"` + optional public-signal proxy notes (never labelled as actual traffic). |
| **Backlinks & Referring Domains** | DataForSEO Backlinks API, Majestic, Moz Links API, or User CSV Import | Requires web-scale link graph index | Clearly explains backlink index is unavailable without provider or imported dataset. |

## 3. User-Imported Data (Zero API Cost)

To keep VijaySEO maximally useful at zero cost, users can import CSV/JSON exports directly into D1:
- Google Keyword Planner CSV exports (Volume, CPC, Competition)
- Google Search Console CSV exports
- Ahrefs/Semrush/Ubersuggest exported keyword & backlink CSVs
- Manual SERP URL lists for low-competition analysis
