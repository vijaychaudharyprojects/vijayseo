import type { DnsLookupResult } from './dns';
import type { HtmlPageInspection } from './http-inspector';

export type TechCategory =
  | 'CMS'
  | 'Framework'
  | 'CDN / Hosting'
  | 'Server'
  | 'Analytics'
  | 'Advertising'
  | 'E-commerce'
  | 'JS Library'
  | 'Security';

export interface DetectedTechnology {
  name: string;
  category: TechCategory;
  certainty: 'detected' | 'possible';
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
}

export interface TechDetectionReport {
  detected: DetectedTechnology[];
  possible: DetectedTechnology[];
  summaryCategories: Record<string, string[]>;
}

interface SignatureRule {
  name: string;
  category: TechCategory;
  check: (ctx: {
    headers: Record<string, string>;
    html: string;
    scripts: string[];
    generator: string;
    dns?: DnsLookupResult;
  }) => { matched: boolean; certainty: 'detected' | 'possible'; evidence: string } | null;
}

const RULES: SignatureRule[] = [
  // CMS
  {
    name: 'WordPress',
    category: 'CMS',
    check: ({ html, scripts, generator }) => {
      if (generator.toLowerCase().includes('wordpress')) {
        return { matched: true, certainty: 'detected', evidence: `Meta generator: ${generator}` };
      }
      if (
        html.includes('/wp-content/') ||
        html.includes('/wp-includes/') ||
        scripts.some((s) => s.includes('wp-content') || s.includes('wp-includes'))
      ) {
        return { matched: true, certainty: 'detected', evidence: 'HTML/script paths include /wp-content/ or /wp-includes/' };
      }
      if (html.includes('wp-json')) {
        return { matched: true, certainty: 'possible', evidence: 'Reference to wp-json endpoint in HTML' };
      }
      return null;
    },
  },
  {
    name: 'Blogger',
    category: 'CMS',
    check: ({ html, generator, dns }) => {
      if (generator.toLowerCase().includes('blogger')) {
        return { matched: true, certainty: 'detected', evidence: `Meta generator: ${generator}` };
      }
      if (html.includes('b:skin') || html.includes('blogger.com/static')) {
        return { matched: true, certainty: 'detected', evidence: 'Blogger template/static assets detected in HTML' };
      }
      if (dns?.cname.some((c) => c.includes('ghs.google'))) {
        return { matched: true, certainty: 'possible', evidence: 'DNS CNAME points to ghs.googlehosted.com' };
      }
      return null;
    },
  },
  {
    name: 'Shopify',
    category: 'E-commerce',
    check: ({ headers, html, scripts, dns }) => {
      if (headers['x-shopify-stage'] || headers['x-shopid']) {
        return { matched: true, certainty: 'detected', evidence: 'HTTP header x-shopify-stage / x-shopid present' };
      }
      if (html.includes('cdn.shopify.com') || scripts.some((s) => s.includes('cdn.shopify.com'))) {
        return { matched: true, certainty: 'detected', evidence: 'Assets served from cdn.shopify.com' };
      }
      if (dns?.cname.some((c) => c.includes('myshopify.com') || c.includes('shops.shopify.com'))) {
        return { matched: true, certainty: 'possible', evidence: 'DNS CNAME references Shopify domain' };
      }
      return null;
    },
  },
  {
    name: 'Wix',
    category: 'CMS',
    check: ({ headers, html, generator }) => {
      if (headers['x-wix-request-id']) {
        return { matched: true, certainty: 'detected', evidence: 'HTTP header x-wix-request-id present' };
      }
      if (generator.toLowerCase().includes('wix') || html.includes('static.wixstatic.com')) {
        return { matched: true, certainty: 'detected', evidence: 'Wix generator or static.wixstatic.com assets found' };
      }
      return null;
    },
  },
  {
    name: 'Webflow',
    category: 'CMS',
    check: ({ html, generator, scripts }) => {
      if (generator.toLowerCase().includes('webflow') || html.includes('data-wf-site')) {
        return { matched: true, certainty: 'detected', evidence: 'Webflow generator or data-wf-site attribute present' };
      }
      if (scripts.some((s) => s.includes('website-files.com') || s.includes('webflow'))) {
        return { matched: true, certainty: 'possible', evidence: 'Script references website-files.com / webflow' };
      }
      return null;
    },
  },
  {
    name: 'Squarespace',
    category: 'CMS',
    check: ({ html, scripts }) => {
      if (html.includes('static1.squarespace.com') || scripts.some((s) => s.includes('squarespace.com'))) {
        return { matched: true, certainty: 'detected', evidence: 'Squarespace static CDN assets found' };
      }
      return null;
    },
  },
  {
    name: 'WooCommerce',
    category: 'E-commerce',
    check: ({ html, scripts }) => {
      if (html.includes('woocommerce') || scripts.some((s) => s.includes('woocommerce'))) {
        return { matched: true, certainty: 'detected', evidence: 'WooCommerce classes or scripts detected in HTML' };
      }
      return null;
    },
  },
  // Frameworks
  {
    name: 'Astro',
    category: 'Framework',
    check: ({ html, generator, scripts }) => {
      if (generator.toLowerCase().includes('astro')) {
        return { matched: true, certainty: 'detected', evidence: `Meta generator: ${generator}` };
      }
      if (html.includes('astro-island') || scripts.some((s) => s.includes('/_astro/'))) {
        return { matched: true, certainty: 'detected', evidence: 'Astro island markup or /_astro/ bundle detected' };
      }
      return null;
    },
  },
  {
    name: 'Next.js',
    category: 'Framework',
    check: ({ headers, html, scripts }) => {
      if ((headers['x-powered-by'] ?? '').toLowerCase().includes('next.js')) {
        return { matched: true, certainty: 'detected', evidence: 'HTTP header x-powered-by: Next.js' };
      }
      if (html.includes('__NEXT_DATA__') || scripts.some((s) => s.includes('/_next/static/'))) {
        return { matched: true, certainty: 'detected', evidence: 'Next.js __NEXT_DATA__ or /_next/static/ scripts found' };
      }
      return null;
    },
  },
  {
    name: 'Nuxt',
    category: 'Framework',
    check: ({ html, scripts }) => {
      if (html.includes('__NUXT__') || scripts.some((s) => s.includes('/_nuxt/'))) {
        return { matched: true, certainty: 'detected', evidence: 'Nuxt __NUXT__ payload or /_nuxt/ assets found' };
      }
      return null;
    },
  },
  {
    name: 'React',
    category: 'JS Library',
    check: ({ html, scripts }) => {
      if (html.includes('data-reactroot') || scripts.some((s) => /react(-dom)?(\.min)?\.js/i.test(s))) {
        return { matched: true, certainty: 'detected', evidence: 'React DOM root attribute or react script bundle detected' };
      }
      if (html.includes('__NEXT_DATA__') || html.includes('react')) {
        return { matched: true, certainty: 'possible', evidence: 'React runtime markers inferred from framework bundle' };
      }
      return null;
    },
  },
  {
    name: 'Vue.js',
    category: 'JS Library',
    check: ({ html, scripts }) => {
      if (scripts.some((s) => /vue(\.runtime)?(\.global)?(\.prod)?\.js/i.test(s)) || /data-v-[a-f0-9]{6,}/i.test(html)) {
        return { matched: true, certainty: 'detected', evidence: 'Vue scoped data-v-* attributes or Vue bundle found' };
      }
      return null;
    },
  },
  {
    name: 'jQuery',
    category: 'JS Library',
    check: ({ scripts }) => {
      if (scripts.some((s) => /jquery([.-]\d|\.(min\.)?js)/i.test(s))) {
        return { matched: true, certainty: 'detected', evidence: 'jQuery script URL detected in <script src>' };
      }
      return null;
    },
  },
  {
    name: 'Tailwind CSS',
    category: 'Framework',
    check: ({ html }) => {
      if (/class=["'][^"']*(?:sm:|md:|lg:|xl:).*(?:flex|grid|px-\d|py-\d)/i.test(html)) {
        return { matched: true, certainty: 'possible', evidence: 'Responsive utility class syntax in HTML matches Tailwind CSS' };
      }
      return null;
    },
  },
  // CDN / Hosting / Server
  {
    name: 'Cloudflare',
    category: 'CDN / Hosting',
    check: ({ headers, dns }) => {
      if (headers['cf-ray'] || (headers['server'] ?? '').toLowerCase() === 'cloudflare') {
        return { matched: true, certainty: 'detected', evidence: `HTTP headers (${headers['cf-ray'] ? 'cf-ray' : 'server: cloudflare'})` };
      }
      if (dns?.ns.some((n) => n.includes('cloudflare.com'))) {
        return { matched: true, certainty: 'detected', evidence: 'Authoritative NS records use Cloudflare DNS' };
      }
      return null;
    },
  },
  {
    name: 'Vercel',
    category: 'CDN / Hosting',
    check: ({ headers, dns }) => {
      if (headers['x-vercel-id'] || (headers['server'] ?? '').toLowerCase() === 'vercel') {
        return { matched: true, certainty: 'detected', evidence: 'HTTP header x-vercel-id or server: Vercel' };
      }
      if (dns?.cname.some((c) => c.includes('vercel-dns.com'))) {
        return { matched: true, certainty: 'possible', evidence: 'DNS CNAME references vercel-dns.com' };
      }
      return null;
    },
  },
  {
    name: 'Netlify',
    category: 'CDN / Hosting',
    check: ({ headers }) => {
      if (headers['x-nf-request-id'] || (headers['server'] ?? '').toLowerCase() === 'netlify') {
        return { matched: true, certainty: 'detected', evidence: 'HTTP header x-nf-request-id or server: Netlify' };
      }
      return null;
    },
  },
  {
    name: 'Nginx',
    category: 'Server',
    check: ({ headers }) => {
      if ((headers['server'] ?? '').toLowerCase().includes('nginx')) {
        return { matched: true, certainty: 'detected', evidence: `HTTP server header: ${headers['server']}` };
      }
      return null;
    },
  },
  {
    name: 'Apache',
    category: 'Server',
    check: ({ headers }) => {
      if ((headers['server'] ?? '').toLowerCase().includes('apache')) {
        return { matched: true, certainty: 'detected', evidence: `HTTP server header: ${headers['server']}` };
      }
      return null;
    },
  },
  {
    name: 'LiteSpeed',
    category: 'Server',
    check: ({ headers }) => {
      if ((headers['server'] ?? '').toLowerCase().includes('litespeed')) {
        return { matched: true, certainty: 'detected', evidence: `HTTP server header: ${headers['server']}` };
      }
      return null;
    },
  },
  // Analytics & Advertising
  {
    name: 'Google Analytics',
    category: 'Analytics',
    check: ({ html, scripts }) => {
      if (
        scripts.some((s) => s.includes('googletagmanager.com/gtag/js') || s.includes('google-analytics.com/analytics.js')) ||
        /\bG-[A-Z0-9]{6,}\b/.test(html)
      ) {
        return { matched: true, certainty: 'detected', evidence: 'GA4/gtag measurement ID or analytics script detected' };
      }
      return null;
    },
  },
  {
    name: 'Google Tag Manager',
    category: 'Analytics',
    check: ({ html, scripts }) => {
      if (
        scripts.some((s) => s.includes('googletagmanager.com/gtm.js')) ||
        /\bGTM-[A-Z0-9]{4,}\b/.test(html)
      ) {
        return { matched: true, certainty: 'detected', evidence: 'GTM container snippet or gtm.js script detected' };
      }
      return null;
    },
  },
  {
    name: 'Google AdSense / Ad Manager',
    category: 'Advertising',
    check: ({ html, scripts }) => {
      if (
        scripts.some((s) => s.includes('googlesyndication.com') || s.includes('doubleclick.net')) ||
        html.includes('ca-pub-')
      ) {
        return { matched: true, certainty: 'detected', evidence: 'Google AdSense publisher tag or googlesyndication script detected' };
      }
      return null;
    },
  },
  {
    name: 'Microsoft Clarity',
    category: 'Analytics',
    check: ({ html, scripts }) => {
      if (scripts.some((s) => s.includes('clarity.ms')) || html.includes('clarity.ms/tag/')) {
        return { matched: true, certainty: 'detected', evidence: 'Microsoft Clarity tracking tag detected' };
      }
      return null;
    },
  },
  {
    name: 'Meta Pixel',
    category: 'Advertising',
    check: ({ html, scripts }) => {
      if (scripts.some((s) => s.includes('connect.facebook.net')) || html.includes('fbq(')) {
        return { matched: true, certainty: 'detected', evidence: 'Facebook Pixel fbevents/fbq snippet detected' };
      }
      return null;
    },
  },
  // Security
  {
    name: 'HSTS (Strict-Transport-Security)',
    category: 'Security',
    check: ({ headers }) => {
      if (headers['strict-transport-security']) {
        return { matched: true, certainty: 'detected', evidence: `Header: ${headers['strict-transport-security']}` };
      }
      return null;
    },
  },
  {
    name: 'Content Security Policy (CSP)',
    category: 'Security',
    check: ({ headers }) => {
      if (headers['content-security-policy']) {
        return { matched: true, certainty: 'detected', evidence: 'HTTP Content-Security-Policy header enforced' };
      }
      return null;
    },
  },
  {
    name: 'Cloudflare Turnstile',
    category: 'Security',
    check: ({ html, scripts }) => {
      if (scripts.some((s) => s.includes('challenges.cloudflare.com/turnstile')) || html.includes('cf-turnstile')) {
        return { matched: true, certainty: 'detected', evidence: 'Cloudflare Turnstile widget/script detected' };
      }
      return null;
    },
  },
];

export function detectTechnologies(
  page: HtmlPageInspection,
  dns?: DnsLookupResult,
): TechDetectionReport {
  const detected: DetectedTechnology[] = [];
  const possible: DetectedTechnology[] = [];
  const summaryCategories: Record<string, string[]> = {};

  const ctx = {
    headers: page.headers,
    html: page.rawHtmlSample,
    scripts: page.scriptSrcs,
    generator: page.generator ?? '',
    dns,
  };

  for (const rule of RULES) {
    const res = rule.check(ctx);
    if (!res || !res.matched) continue;

    const entry: DetectedTechnology = {
      name: rule.name,
      category: rule.category,
      certainty: res.certainty,
      confidence: res.certainty === 'detected' ? 'high' : 'medium',
      evidence: res.evidence,
    };

    if (res.certainty === 'detected') {
      detected.push(entry);
    } else {
      possible.push(entry);
    }

    if (!summaryCategories[rule.category]) {
      summaryCategories[rule.category] = [];
    }
    summaryCategories[rule.category].push(rule.name);
  }

  return { detected, possible, summaryCategories };
}
