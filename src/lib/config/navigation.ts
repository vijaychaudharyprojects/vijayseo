import type { ToolAvailabilityStatus } from '../types/seo';

export type NavGroupId =
  | 'workspace'
  | 'domain'
  | 'keywords'
  | 'technical'
  | 'system';

export type NavIconName =
  | 'LayoutDashboard'
  | 'Globe'
  | 'Activity'
  | 'Swords'
  | 'Clock'
  | 'Cpu'
  | 'Search'
  | 'Target'
  | 'IndianRupee'
  | 'GitCompareArrows'
  | 'ListTree'
  | 'ShieldCheck'
  | 'Link2'
  | 'Layers'
  | 'FolderKanban'
  | 'FileSpreadsheet'
  | 'SlidersHorizontal';

export interface NavToolItem {
  id: string;
  order: number;
  title: string;
  href: string;
  group: NavGroupId;
  icon: NavIconName;
  description: string;
  phase: number;
  status: ToolAvailabilityStatus;
  inputPlaceholder: string;
  dataSources: string[];
  requiresApiKey: boolean;
}

export interface NavGroup {
  id: NavGroupId;
  label: string;
  defaultOpen: boolean;
}

export const NAV_GROUPS: NavGroup[] = [
  { id: 'workspace', label: 'Workspace', defaultOpen: true },
  { id: 'domain', label: 'Domain & Competitor', defaultOpen: true },
  { id: 'keywords', label: 'Keywords & SERP', defaultOpen: true },
  { id: 'technical', label: 'Technical & Off-Page', defaultOpen: true },
  { id: 'system', label: 'Library & Settings', defaultOpen: true },
];

export const NAV_TOOLS: NavToolItem[] = [
  {
    id: 'overview',
    order: 1,
    title: 'Overview',
    href: '/',
    group: 'workspace',
    icon: 'LayoutDashboard',
    description:
      'Centralized workspace summary, quick research launcher, saved projects, and provider readiness.',
    phase: 1,
    status: 'operational',
    inputPlaceholder: 'Enter domain (example.com) or seed keyword...',
    dataSources: ['Worker Health API', 'D1 / KV Bindings'],
    requiresApiKey: false,
  },
  {
    id: 'domain',
    order: 2,
    title: 'Domain Analyzer',
    href: '/domain',
    group: 'domain',
    icon: 'Globe',
    description:
      'Inspect RDAP registration, DNS records, HTTP status, redirects, SSL signals, metadata, and detected tech stack.',
    phase: 2,
    status: 'operational',
    inputPlaceholder: 'https://example.com or example.com',
    dataSources: ['RDAP', 'DNS-over-HTTPS', 'HTTP/HTML Inspector'],
    requiresApiKey: false,
  },
  {
    id: 'traffic',
    order: 3,
    title: 'Traffic Checker',
    href: '/traffic',
    group: 'domain',
    icon: 'Activity',
    description:
      'Analyze third-party traffic estimates when configured, or verified Search Console traffic for owned domains.',
    phase: 4,
    status: 'operational',
    inputPlaceholder: 'example.com',
    dataSources: ['Similarweb / Traffic API (optional)', 'Public Signals Alternative'],
    requiresApiKey: true,
  },
  {
    id: 'keywords',
    order: 4,
    title: 'Keyword Research',
    href: '/keywords',
    group: 'keywords',
    icon: 'Search',
    description:
      'Discover 200+ multilingual keywords across 22+ countries with Est. Demand Tiers, localized CPC, KD breakdown, Use/Tool intent, and Tool Website blueprints.',
    phase: 3,
    status: 'operational',
    inputPlaceholder: 'best crm software india',
    dataSources: ['Google/Bing Autocomplete', 'CSV Import', 'Keyword API (optional)'],
    requiresApiKey: false,
  },
  {
    id: 'keyword-difficulty',
    order: 5,
    title: 'Keyword Difficulty Finder',
    href: '/keyword-difficulty',
    group: 'keywords',
    icon: 'Target',
    description:
      'Analyze country-specific Keyword Difficulty factors, run Live SERP KD checks, and find low-competition opportunities.',
    phase: 3,
    status: 'operational',
    inputPlaceholder: 'cloud accounting for small business',
    dataSources: ['Autocomplete Expansion', 'Difficulty & Opportunity Scorer'],
    requiresApiKey: false,
  },
  {
    id: 'high-cpc',
    order: 6,
    title: 'High CPC Finder',
    href: '/high-cpc',
    group: 'keywords',
    icon: 'IndianRupee',
    description:
      'Surface localized CPC benchmarks & AdSense RPM tiers across 16+ verticals (including online tools, SaaS, finance, insurance) in 22+ markets.',
    phase: 3,
    status: 'operational',
    inputPlaceholder: 'term life insurance calculator',
    dataSources: ['Niche Monetization Benchmarks', 'Keyword Planner / CSV'],
    requiresApiKey: false,
  },
  {
    id: 'competitors',
    order: 7,
    title: 'Competitor Analysis',
    href: '/competitors',
    group: 'domain',
    icon: 'Swords',
    description:
      'Compare your site against competitors across age, tech stack, SEO health, backlinks, and traffic intelligence.',
    phase: 4,
    status: 'operational',
    inputPlaceholder: 'mysite.com vs competitor.com',
    dataSources: ['RDAP + DoH + Edge HTML Inspector'],
    requiresApiKey: false,
  },
  {
    id: 'keyword-gap',
    order: 8,
    title: 'Keyword Gap',
    href: '/keyword-gap',
    group: 'keywords',
    icon: 'GitCompareArrows',
    description:
      'Identify keywords competitors cover that your website misses, plus shared and commercial-gap opportunities.',
    phase: 4,
    status: 'operational',
    inputPlaceholder: 'Compare your queries/topics vs competitor',
    dataSources: ['GSC / CSV Lists', 'Live HTML Topic Comparison'],
    requiresApiKey: false,
  },
  {
    id: 'domain-age',
    order: 9,
    title: 'Domain Age Checker',
    href: '/domain-age',
    group: 'domain',
    icon: 'Clock',
    description:
      'Check exact registration age (years, months, days), expiry, registrar, and nameservers via RDAP (single or bulk).',
    phase: 2,
    status: 'operational',
    inputPlaceholder: 'example.com',
    dataSources: ['RDAP Bootstrap (rdap.org / NIXI / Verisign)'],
    requiresApiKey: false,
  },
  {
    id: 'tech-stack',
    order: 10,
    title: 'Technology Checker',
    href: '/tech-stack',
    group: 'domain',
    icon: 'Cpu',
    description:
      'Detect CMS, JS frameworks, CDN, hosting hints, analytics, and ad platforms with explicit evidence & confidence.',
    phase: 2,
    status: 'operational',
    inputPlaceholder: 'https://example.com',
    dataSources: ['HTTP Headers', 'HTML / Script Signatures', 'DNS CNAME/NS Hints'],
    requiresApiKey: false,
  },
  {
    id: 'audit',
    order: 11,
    title: 'SEO Site Audit',
    href: '/audit',
    group: 'technical',
    icon: 'ShieldCheck',
    description:
      'Polite, robots-respecting crawl checking technical indexability, on-page structure, broken links, and Core Web Vitals.',
    phase: 5,
    status: 'operational',
    inputPlaceholder: 'https://example.com',
    dataSources: ['Polite Edge Crawler', 'Google PageSpeed Insights API'],
    requiresApiKey: false,
  },
  {
    id: 'backlinks',
    order: 12,
    title: 'Backlink Checker',
    href: '/backlinks',
    group: 'technical',
    icon: 'Link2',
    description:
      'Inspect referring domains, anchor text, follow/nofollow ratios, and link datasets from providers or CSV imports.',
    phase: 5,
    status: 'operational',
    inputPlaceholder: 'example.com',
    dataSources: ['Backlink Provider API (optional)', 'CSV Backlink Import'],
    requiresApiKey: true,
  },
  {
    id: 'serp',
    order: 13,
    title: 'SERP Analyzer',
    href: '/serp',
    group: 'keywords',
    icon: 'ListTree',
    description:
      'Evaluate ranking URLs, page types, search intent, SERP features, and People Also Ask via SERP APIs or manual import.',
    phase: 4,
    status: 'operational',
    inputPlaceholder: 'best seo tools for startups',
    dataSources: ['Configured SERP API (optional)', 'Manual SERP URL Live Inspector'],
    requiresApiKey: false,
  },
  {
    id: 'bulk',
    order: 14,
    title: 'Bulk Tools',
    href: '/bulk',
    group: 'technical',
    icon: 'Layers',
    description:
      'Batch-run domain age, HTTP status, redirects, tech detection, titles, meta descriptions, and broken link checks.',
    phase: 5,
    status: 'operational',
    inputPlaceholder: 'Paste URLs or domains (one per line) or upload CSV',
    dataSources: ['RDAP', 'Edge HTTP Fetcher', 'Tech Fingerprinter'],
    requiresApiKey: false,
  },
  {
    id: 'projects',
    order: 15,
    title: 'Saved Projects',
    href: '/projects',
    group: 'system',
    icon: 'FolderKanban',
    description:
      'Organize researched domains, saved keyword lists, and historical snapshots persisted in Cloudflare D1.',
    phase: 6,
    status: 'operational',
    inputPlaceholder: 'Filter projects by name or domain...',
    dataSources: ['Cloudflare D1'],
    requiresApiKey: false,
  },
  {
    id: 'reports',
    order: 16,
    title: 'Reports',
    href: '/reports',
    group: 'system',
    icon: 'FileSpreadsheet',
    description:
      'Generate printable PDF-ready reports and export CSV or JSON datasets from domain, keyword, and audit runs.',
    phase: 6,
    status: 'operational',
    inputPlaceholder: 'Search saved exports and printable reports...',
    dataSources: ['Cloudflare D1', 'Browser Print / CSV / JSON'],
    requiresApiKey: false,
  },
  {
    id: 'settings',
    order: 17,
    title: 'API Settings',
    href: '/settings',
    group: 'system',
    icon: 'SlidersHorizontal',
    description:
      'Configure theme, India/INR defaults, provider connections, cache TTLs, database status, and access security.',
    phase: 1,
    status: 'operational',
    inputPlaceholder: 'Search provider or setting...',
    dataSources: ['Runtime Environment', 'Cloudflare Bindings', 'D1 Settings'],
    requiresApiKey: false,
  },
];

export function getToolById(id: string): NavToolItem | undefined {
  return NAV_TOOLS.find((tool) => tool.id === id);
}

export function getToolByHref(pathname: string): NavToolItem | undefined {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  return NAV_TOOLS.find((tool) => tool.href === normalized);
}
