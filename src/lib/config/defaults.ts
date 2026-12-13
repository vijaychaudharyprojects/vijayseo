import type { ProviderDescriptor, WorkspacePreferences } from '../types/seo';

export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = {
  theme: 'dark',
  countryCode: 'IN',
  countryName: 'India',
  currency: 'INR',
  searchEngine: 'google.co.in',
};

export interface MarketPreset {
  countryCode: string;
  countryName: string;
  currency: string;
  currencySymbol: string;
  searchEngine: string;
}

export const MARKET_PRESETS: MarketPreset[] = [
  {
    countryCode: 'IN',
    countryName: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    searchEngine: 'google.co.in',
  },
  {
    countryCode: 'US',
    countryName: 'United States',
    currency: 'USD',
    currencySymbol: '$',
    searchEngine: 'google.com',
  },
  {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    currency: 'GBP',
    currencySymbol: '£',
    searchEngine: 'google.co.uk',
  },
  {
    countryCode: 'CA',
    countryName: 'Canada',
    currency: 'CAD',
    currencySymbol: 'CA$',
    searchEngine: 'google.ca',
  },
  {
    countryCode: 'AU',
    countryName: 'Australia',
    currency: 'AUD',
    currencySymbol: 'A$',
    searchEngine: 'google.com.au',
  },
  {
    countryCode: 'SG',
    countryName: 'Singapore',
    currency: 'SGD',
    currencySymbol: 'S$',
    searchEngine: 'google.com.sg',
  },
  {
    countryCode: 'DE',
    countryName: 'Germany',
    currency: 'EUR',
    currencySymbol: '€',
    searchEngine: 'google.de',
  },
];

export const PROVIDER_CATALOG: Omit<ProviderDescriptor, 'configured'>[] = [
  {
    id: 'rdap',
    name: 'Public RDAP Registry',
    category: 'domain_dns',
    tier: 'free_public',
    requiresKey: false,
    description:
      'Queries IANA-bootstrapped RDAP endpoints for creation date, expiry, registrar, and nameservers.',
    capabilities: ['Domain Age', 'Registrar Info', 'Nameservers'],
  },
  {
    id: 'doh-dns',
    name: 'DNS-over-HTTPS (Cloudflare / Google)',
    category: 'domain_dns',
    tier: 'free_public',
    requiresKey: false,
    description:
      'Resolves A, AAAA, CNAME, MX, NS, TXT, and SOA records without regional DNS socket limits.',
    capabilities: ['DNS Records', 'SPF / DMARC Signals', 'CDN CNAME Hints'],
  },
  {
    id: 'http-inspector',
    name: 'SSRF-Safe HTTP & HTML Inspector',
    category: 'domain_dns',
    tier: 'free_public',
    requiresKey: false,
    description:
      'Inspects status codes, redirect chains, TLS, meta tags, headings, robots.txt, sitemaps, and tech fingerprints.',
    capabilities: ['Tech Stack Detection', 'On-Page SEO Audit', 'Redirect Tracer'],
  },
  {
    id: 'pagespeed',
    name: 'Google PageSpeed Insights API',
    category: 'performance',
    tier: 'free_public',
    requiresKey: false,
    envVarHint: 'PAGESPEED_API_KEY',
    description:
      'Retrieves Lighthouse performance audits and Chrome UX Core Web Vitals (optional key increases quota).',
    capabilities: ['Core Web Vitals', 'Lighthouse Diagnostics'],
  },
  {
    id: 'search-console',
    name: 'Google Search Console OAuth',
    category: 'search_console',
    tier: 'free_oauth',
    requiresKey: true,
    envVarHint: 'GSC_CLIENT_ID / GSC_CLIENT_SECRET',
    description:
      'Retrieves first-party verified queries, clicks, impressions, CTR, and position for properties you own.',
    capabilities: ['Verified Queries', 'Actual Clicks & CTR', 'Top Pages'],
  },
  {
    id: 'google-ads',
    name: 'Google Ads Keyword Planner / Keyword API',
    category: 'keywords',
    tier: 'optional_paid',
    requiresKey: true,
    envVarHint: 'GOOGLE_ADS_DEVELOPER_TOKEN / KEYWORD_PROVIDER_KEY',
    description:
      'Supplies real search volume ranges, CPC bids, and paid competition metrics when configured.',
    capabilities: ['Search Volume', 'CPC Bids', 'Paid Competition'],
  },
  {
    id: 'serp-api',
    name: 'Configurable SERP Intelligence API',
    category: 'serp',
    tier: 'optional_paid',
    requiresKey: true,
    envVarHint: 'SERP_API_KEY',
    description:
      'Fetches live SERP rankings, featured snippets, and People Also Ask without scraping or CAPTCHA bypass.',
    capabilities: ['Top Ranking URLs', 'SERP Features', 'Competitor Gap'],
  },
  {
    id: 'traffic-api',
    name: 'Traffic Intelligence API (Similarweb / Labs)',
    category: 'traffic',
    tier: 'optional_paid',
    requiresKey: true,
    envVarHint: 'TRAFFIC_API_KEY',
    description:
      'Provides third-party estimated monthly visits, organic traffic, and country splits for competitor sites.',
    capabilities: ['Estimated Total Visits', 'Traffic Channels', 'Country Distribution'],
  },
  {
    id: 'backlink-api',
    name: 'Backlink Intelligence API',
    category: 'backlinks',
    tier: 'optional_paid',
    requiresKey: true,
    envVarHint: 'BACKLINK_API_KEY',
    description:
      'Supplies referring domains, follow/nofollow ratios, and anchor text profiles when connected.',
    capabilities: ['Referring Domains', 'Anchor Text', 'New / Lost Links'],
  },
];
