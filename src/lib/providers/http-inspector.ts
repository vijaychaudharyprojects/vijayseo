import { safeFetchWithRedirects, type RedirectHop } from '../security/safe-fetch';
import type { MetricProvenance } from '../types/seo';

export interface HtmlPageInspection {
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  httpsEnabled: boolean;
  httpStatus: number;
  statusText: string;
  responseTimeMs: number;
  redirectChain: RedirectHop[];
  headers: Record<string, string>;
  title: string | null;
  metaDescription: string | null;
  language: string | null;
  favicon: string | null;
  canonicalUrl: string | null;
  robotsMeta: string | null;
  xRobotsTag: string | null;
  viewport: string | null;
  generator: string | null;
  openGraph: Record<string, string>;
  structuredDataTypes: string[];
  headings: {
    h1: string[];
    h2: string[];
    h3Count: number;
  };
  wordCount: number;
  images: {
    total: number;
    missingAlt: number;
  };
  links: {
    internalCount: number;
    externalCount: number;
    internalUrls: string[];
    externalUrls: string[];
  };
  scriptSrcs: string[];
  stylesheetHrefs: string[];
  rawHtmlSample: string;
  robotsTxt: {
    found: boolean;
    status: number;
    sitemaps: string[];
    disallowsAll: boolean;
    disallowRules: string[];
    preview: string;
  };
  sitemapXml: {
    found: boolean;
    url: string | null;
    urlCount: number;
    sampleUrls: string[];
  };
  error?: string;
  provenance: MetricProvenance;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&nbsp;', ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tag)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

export function extractHtmlSignals(html: string, baseUrl: string) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? stripTags(titleMatch[1]) || null : null;

  const htmlTagMatch = /<html\b[^>]*>/i.exec(html);
  const language = htmlTagMatch
    ? parseAttributes(htmlTagMatch[0]).lang ?? null
    : null;

  let metaDescription: string | null = null;
  let robotsMeta: string | null = null;
  let viewport: string | null = null;
  let generator: string | null = null;
  const openGraph: Record<string, string> = {};

  const metaRegex = /<meta\b[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaRegex.exec(html)) !== null) {
    const attrs = parseAttributes(metaMatch[0]);
    const name = (attrs.name ?? '').toLowerCase();
    const property = (attrs.property ?? '').toLowerCase();
    const content = attrs.content ?? '';
    if (!content) continue;
    if (name === 'description' && !metaDescription) metaDescription = content;
    if (name === 'robots' && !robotsMeta) robotsMeta = content;
    if (name === 'viewport' && !viewport) viewport = content;
    if (name === 'generator' && !generator) generator = content;
    if (property.startsWith('og:')) openGraph[property] = content;
  }

  let canonicalUrl: string | null = null;
  let favicon: string | null = null;
  const stylesheetHrefs: string[] = [];

  const linkRegex = /<link\b[^>]*>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(html)) !== null) {
    const attrs = parseAttributes(linkMatch[0]);
    const rel = (attrs.rel ?? '').toLowerCase();
    const href = attrs.href ?? '';
    if (!href) continue;
    if (rel.split(/\s+/).includes('canonical') && !canonicalUrl) {
      try {
        canonicalUrl = new URL(href, baseUrl).toString();
      } catch {
        canonicalUrl = href;
      }
    }
    if ((rel.includes('icon') || rel === 'shortcut icon') && !favicon) {
      try {
        favicon = new URL(href, baseUrl).toString();
      } catch {
        favicon = href;
      }
    }
    if (rel.split(/\s+/).includes('stylesheet')) {
      stylesheetHrefs.push(href);
    }
  }

  const scriptSrcs: string[] = [];
  const scriptRegex = /<script\b[^>]*>/gi;
  let scriptMatch: RegExpExecArray | null;
  while ((scriptMatch = scriptRegex.exec(html)) !== null) {
    const attrs = parseAttributes(scriptMatch[0]);
    if (attrs.src) scriptSrcs.push(attrs.src);
  }

  const structuredDataTypes: string[] = [];
  const jsonLdRegex =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let jsonLdMatch: RegExpExecArray | null;
  while ((jsonLdMatch = jsonLdRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(jsonLdMatch[1]) as unknown;
      const collectTypes = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(collectTypes);
          return;
        }
        const rec = node as Record<string, unknown>;
        if (typeof rec['@type'] === 'string') {
          structuredDataTypes.push(rec['@type']);
        } else if (Array.isArray(rec['@type'])) {
          for (const t of rec['@type']) {
            if (typeof t === 'string') structuredDataTypes.push(t);
          }
        }
        if (Array.isArray(rec['@graph'])) {
          rec['@graph'].forEach(collectTypes);
        }
      };
      collectTypes(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  const h1: string[] = [];
  const h2: string[] = [];
  const h1Regex = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
  let m: RegExpExecArray | null;
  while ((m = h1Regex.exec(html)) !== null) {
    const text = stripTags(m[1]);
    if (text) h1.push(text);
  }
  const h2Regex = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;
  while ((m = h2Regex.exec(html)) !== null) {
    const text = stripTags(m[1]);
    if (text) h2.push(text);
  }
  const h3Count = (html.match(/<h3\b[^>]*>/gi) ?? []).length;

  const imgRegex = /<img\b[^>]*>/gi;
  let imgTotal = 0;
  let imgMissingAlt = 0;
  while ((m = imgRegex.exec(html)) !== null) {
    imgTotal += 1;
    const attrs = parseAttributes(m[0]);
    if (attrs.alt === undefined || attrs.alt.trim() === '') {
      imgMissingAlt += 1;
    }
  }

  let baseHostname = '';
  try {
    baseHostname = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    baseHostname = '';
  }

  const internalSet = new Set<string>();
  const externalSet = new Set<string>();
  let internalCount = 0;
  let externalCount = 0;

  const anchorRegex = /<a\b[^>]*>/gi;
  while ((m = anchorRegex.exec(html)) !== null) {
    const attrs = parseAttributes(m[0]);
    const href = attrs.href ?? '';
    if (
      !href ||
      href.startsWith('#') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('javascript:')
    ) {
      continue;
    }
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
      if (resolved.hostname.toLowerCase() === baseHostname) {
        internalCount += 1;
        if (internalSet.size < 40) internalSet.add(resolved.toString());
      } else {
        externalCount += 1;
        if (externalSet.size < 40) externalSet.add(resolved.toString());
      }
    } catch {
      // Ignore malformed hrefs
    }
  }

  const bodyOnly = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ');
  const visibleText = stripTags(bodyOnly);
  const words = visibleText.split(/\s+/).filter((w) => w.length > 0);

  return {
    title,
    metaDescription,
    language,
    favicon,
    canonicalUrl,
    robotsMeta,
    viewport,
    generator,
    openGraph,
    structuredDataTypes: [...new Set(structuredDataTypes)],
    headings: {
      h1: h1.slice(0, 10),
      h2: h2.slice(0, 20),
      h3Count,
    },
    wordCount: words.length,
    images: {
      total: imgTotal,
      missingAlt: imgMissingAlt,
    },
    links: {
      internalCount,
      externalCount,
      internalUrls: [...internalSet],
      externalUrls: [...externalSet],
    },
    scriptSrcs: scriptSrcs.slice(0, 60),
    stylesheetHrefs: stylesheetHrefs.slice(0, 40),
  };
}

export function parseRobotsTxt(raw: string): {
  sitemaps: string[];
  disallowsAll: boolean;
  disallowRules: string[];
} {
  const sitemaps: string[] = [];
  const disallowRules: string[] = [];
  let activeForWildcard = false;
  let disallowsAll = false;

  for (const line of raw.split(/\r?\n/)) {
    const clean = line.split('#')[0].trim();
    if (!clean) continue;
    const colonIdx = clean.indexOf(':');
    if (colonIdx === -1) continue;
    const directive = clean.slice(0, colonIdx).trim().toLowerCase();
    const val = clean.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      activeForWildcard = val === '*' || val.toLowerCase().includes('vijayseo');
    } else if (directive === 'disallow' && activeForWildcard && val) {
      disallowRules.push(val);
      if (val === '/') disallowsAll = true;
    } else if (directive === 'sitemap' && val) {
      sitemaps.push(val);
    }
  }

  return {
    sitemaps: [...new Set(sitemaps)],
    disallowsAll,
    disallowRules: [...new Set(disallowRules)].slice(0, 30),
  };
}

export function isPathAllowedByRobots(
  pathname: string,
  disallowRules: string[],
): boolean {
  for (const rule of disallowRules) {
    if (rule === '/') return false;
    if (rule.startsWith('/') && pathname.startsWith(rule.replace(/\*$/, ''))) {
      return false;
    }
  }
  return true;
}

export async function inspectWebsite(
  rawUrl: string,
  options?: { includeRobotsAndSitemap?: boolean },
): Promise<HtmlPageInspection> {
  const nowIso = new Date().toISOString();
  const pageRes = await safeFetchWithRedirects(rawUrl, {
    timeoutMs: 10000,
    maxRedirects: 6,
    maxBytes: 1_000_000,
  });

  if (pageRes.status === 0 && pageRes.error) {
    return {
      requestedUrl: rawUrl,
      finalUrl: pageRes.finalUrl,
      hostname: pageRes.finalHostname,
      httpsEnabled: pageRes.finalUrl.startsWith('https://'),
      httpStatus: 0,
      statusText: pageRes.statusText,
      responseTimeMs: pageRes.responseTimeMs,
      redirectChain: pageRes.redirectChain,
      headers: pageRes.headers,
      title: null,
      metaDescription: null,
      language: null,
      favicon: null,
      canonicalUrl: null,
      robotsMeta: null,
      xRobotsTag: null,
      viewport: null,
      generator: null,
      openGraph: {},
      structuredDataTypes: [],
      headings: { h1: [], h2: [], h3Count: 0 },
      wordCount: 0,
      images: { total: 0, missingAlt: 0 },
      links: { internalCount: 0, externalCount: 0, internalUrls: [], externalUrls: [] },
      scriptSrcs: [],
      stylesheetHrefs: [],
      rawHtmlSample: '',
      robotsTxt: {
        found: false,
        status: 0,
        sitemaps: [],
        disallowsAll: false,
        disallowRules: [],
        preview: '',
      },
      sitemapXml: { found: false, url: null, urlCount: 0, sampleUrls: [] },
      error: pageRes.error,
      provenance: {
        origin: 'unavailable',
        confidence: 'insufficient',
        source: 'SSRF-Safe HTTP Inspector',
        fetchedAt: nowIso,
        note: pageRes.error,
      },
    };
  }

  const origin = new URL(pageRes.finalUrl).origin;
  const extracted = extractHtmlSignals(pageRes.body, pageRes.finalUrl);

  let robotsTxt = {
    found: false,
    status: 0,
    sitemaps: [] as string[],
    disallowsAll: false,
    disallowRules: [] as string[],
    preview: '',
  };
  let sitemapXml = {
    found: false,
    url: null as string | null,
    urlCount: 0,
    sampleUrls: [] as string[],
  };

  if (options?.includeRobotsAndSitemap !== false) {
    const robotsRes = await safeFetchWithRedirects(`${origin}/robots.txt`, {
      timeoutMs: 5000,
      maxBytes: 100_000,
      accept: 'text/plain,*/*',
    });
    if (robotsRes.status >= 200 && robotsRes.status < 300 && robotsRes.body) {
      const parsedRobots = parseRobotsTxt(robotsRes.body);
      robotsTxt = {
        found: true,
        status: robotsRes.status,
        sitemaps: parsedRobots.sitemaps,
        disallowsAll: parsedRobots.disallowsAll,
        disallowRules: parsedRobots.disallowRules,
        preview: robotsRes.body.slice(0, 1200),
      };
    } else {
      robotsTxt.status = robotsRes.status;
    }

    const candidateSitemap = robotsTxt.sitemaps[0] ?? `${origin}/sitemap.xml`;
    const sitemapRes = await safeFetchWithRedirects(candidateSitemap, {
      timeoutMs: 6000,
      maxBytes: 400_000,
      accept: 'application/xml,text/xml,*/*',
    });
    if (
      sitemapRes.status >= 200 &&
      sitemapRes.status < 300 &&
      (sitemapRes.body.includes('<urlset') || sitemapRes.body.includes('<sitemapindex'))
    ) {
      const locs: string[] = [];
      const locRegex = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
      let locMatch: RegExpExecArray | null;
      while ((locMatch = locRegex.exec(sitemapRes.body)) !== null) {
        locs.push(locMatch[1].trim());
      }
      sitemapXml = {
        found: true,
        url: sitemapRes.finalUrl,
        urlCount: locs.length,
        sampleUrls: locs.slice(0, 25),
      };
    }
  }

  return {
    requestedUrl: rawUrl,
    finalUrl: pageRes.finalUrl,
    hostname: pageRes.finalHostname,
    httpsEnabled: pageRes.finalUrl.startsWith('https://'),
    httpStatus: pageRes.status,
    statusText: pageRes.statusText,
    responseTimeMs: pageRes.responseTimeMs,
    redirectChain: pageRes.redirectChain,
    headers: pageRes.headers,
    ...extracted,
    xRobotsTag: pageRes.headers['x-robots-tag'] ?? null,
    rawHtmlSample: pageRes.body.slice(0, 250_000),
    robotsTxt,
    sitemapXml,
    provenance: {
      origin: 'public_observable',
      confidence: pageRes.status > 0 ? 'high' : 'insufficient',
      source: 'SSRF-Safe Edge HTTP/HTML Inspector',
      fetchedAt: nowIso,
    },
  };
}
