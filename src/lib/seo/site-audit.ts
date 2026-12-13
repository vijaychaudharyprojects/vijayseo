import {
  inspectWebsite,
  isPathAllowedByRobots,
  type HtmlPageInspection,
} from '../providers/http-inspector';
import type { PageSpeedReport } from '../providers/pagespeed';
import { safeFetchWithRedirects } from '../security/safe-fetch';
import { sanitizeAndValidateUrl } from '../security/url-guard';

export interface AuditIssueItem {
  severity: 'critical' | 'warning' | 'passed';
  category: 'Technical SEO' | 'On-Page SEO' | 'Performance & Mobile';
  code: string;
  title: string;
  description: string;
  recommendation: string;
  affectedUrl?: string;
}

export interface CrawledPageSummary {
  url: string;
  status: number;
  responseTimeMs: number;
  title: string | null;
  metaDescription: string | null;
  h1Count: number;
  wordCount: number;
  imagesMissingAlt: number;
  canonicalUrl: string | null;
  noindex: boolean;
}

export interface SiteAuditReport {
  targetUrl: string;
  domain: string;
  healthScore: number;
  scoreBreakdown: {
    technicalScore: number;
    onPageScore: number;
    performanceScore: number;
    methodology: string;
  };
  summaryCounts: {
    critical: number;
    warnings: number;
    passed: number;
    pagesCrawled: number;
    brokenLinksFound: number;
    duplicateTitles: number;
    duplicateDescriptions: number;
  };
  robotsAllowed: boolean;
  robotsTxtFound: boolean;
  sitemapFound: boolean;
  sitemapUrlCount: number;
  orphanSitemapCandidates: string[];
  brokenLinks: { url: string; status: number }[];
  crawledPages: CrawledPageSummary[];
  issues: AuditIssueItem[];
  pagespeed: PageSpeedReport | null;
  disclaimer: string;
  auditedAt: string;
}

export async function runSiteAudit(
  rawUrl: string,
  options?: {
    maxPages?: number;
    pagespeed?: PageSpeedReport | null;
  },
): Promise<SiteAuditReport> {
  const maxPages = Math.min(8, Math.max(1, options?.maxPages ?? 5));
  const rootPage = await inspectWebsite(rawUrl, { includeRobotsAndSitemap: true });
  const domain = rootPage.hostname || new URL(rootPage.finalUrl || rawUrl).hostname;
  const issues: AuditIssueItem[] = [];

  if (rootPage.httpStatus === 0 && rootPage.error) {
    issues.push({
      severity: 'critical',
      category: 'Technical SEO',
      code: 'ROOT_UNREACHABLE',
      title: 'Target website unreachable',
      description: rootPage.error,
      recommendation: 'Verify DNS resolution, TLS certificate, and public HTTP/HTTPS reachability.',
      affectedUrl: rawUrl,
    });
    return {
      targetUrl: rawUrl,
      domain,
      healthScore: 0,
      scoreBreakdown: {
        technicalScore: 0,
        onPageScore: 0,
        performanceScore: 0,
        methodology:
          'Weighted score: Technical SEO (40%) + On-Page SEO (40%) + Performance/Mobile (20%).',
      },
      summaryCounts: {
        critical: 1,
        warnings: 0,
        passed: 0,
        pagesCrawled: 0,
        brokenLinksFound: 0,
        duplicateTitles: 0,
        duplicateDescriptions: 0,
      },
      robotsAllowed: true,
      robotsTxtFound: false,
      sitemapFound: false,
      sitemapUrlCount: 0,
      orphanSitemapCandidates: [],
      brokenLinks: [],
      crawledPages: [],
      issues,
      pagespeed: options?.pagespeed ?? null,
      disclaimer:
        'Automated HTML, HTTP, robots.txt, and PageSpeed checks evaluate observable site health—not full Google Search ranking algorithms.',
      auditedAt: new Date().toISOString(),
    };
  }

  const robotsAllowed = !rootPage.robotsTxt.disallowsAll;

  // Crawl additional internal pages up to maxPages while respecting robots.txt
  const crawledInspections: HtmlPageInspection[] = [rootPage];
  const visitedUrls = new Set<string>([rootPage.finalUrl]);

  if (robotsAllowed && maxPages > 1) {
    const candidateQueue = [
      ...rootPage.links.internalUrls,
      ...rootPage.sitemapXml.sampleUrls,
    ].filter((u) => {
      try {
        const parsed = new URL(u);
        return (
          parsed.hostname.toLowerCase() === domain.toLowerCase() &&
          !visitedUrls.has(parsed.toString()) &&
          isPathAllowedByRobots(parsed.pathname, rootPage.robotsTxt.disallowRules)
        );
      } catch {
        return false;
      }
    });

    const uniqueCandidates = [...new Set(candidateQueue)].slice(0, maxPages - 1);
    const batch = await Promise.all(
      uniqueCandidates.map((u) =>
        inspectWebsite(u, { includeRobotsAndSitemap: false }),
      ),
    );
    for (const p of batch) {
      if (p.httpStatus > 0 && !visitedUrls.has(p.finalUrl)) {
        visitedUrls.add(p.finalUrl);
        crawledInspections.push(p);
      }
    }
  }

  // Probe up to 10 discovered links for broken HTTP status (4xx/5xx/0)
  const linkCandidates = [
    ...new Set([
      ...rootPage.links.internalUrls.slice(0, 6),
      ...rootPage.links.externalUrls.slice(0, 4),
    ]),
  ];
  const brokenLinks: { url: string; status: number }[] = [];
  const linkResults = await Promise.all(
    linkCandidates.map(async (linkUrl) => {
      const check = sanitizeAndValidateUrl(linkUrl);
      if (!check.ok) return { url: linkUrl, status: 0 };
      const res = await safeFetchWithRedirects(linkUrl, {
        method: 'HEAD',
        timeoutMs: 5000,
        maxRedirects: 4,
      });
      return { url: linkUrl, status: res.status };
    }),
  );
  for (const lr of linkResults) {
    if (lr.status === 0 || lr.status >= 400) {
      brokenLinks.push(lr);
    }
  }

  // Technical checks
  if (rootPage.httpsEnabled) {
    issues.push({
      severity: 'passed',
      category: 'Technical SEO',
      code: 'HTTPS_OK',
      title: 'HTTPS encryption enabled',
      description: 'Site resolves over secure HTTPS protocol.',
      recommendation: 'Keep TLS certificates auto-renewed and HSTS active.',
    });
  } else {
    issues.push({
      severity: 'critical',
      category: 'Technical SEO',
      code: 'HTTPS_MISSING',
      title: 'HTTPS not enforced',
      description: `Final URL (${rootPage.finalUrl}) does not use HTTPS.`,
      recommendation: 'Enable HTTPS and redirect all HTTP requests permanently (301) to HTTPS.',
      affectedUrl: rootPage.finalUrl,
    });
  }

  if (rootPage.httpStatus >= 200 && rootPage.httpStatus < 300) {
    issues.push({
      severity: 'passed',
      category: 'Technical SEO',
      code: 'HTTP_200',
      title: `Homepage returns HTTP ${rootPage.httpStatus}`,
      description: 'Primary page responded cleanly without server errors.',
      recommendation: 'No action needed.',
    });
  } else {
    issues.push({
      severity: 'critical',
      category: 'Technical SEO',
      code: 'HTTP_NON_200',
      title: `Unexpected HTTP status ${rootPage.httpStatus}`,
      description: `Primary URL returned status ${rootPage.httpStatus} (${rootPage.statusText}).`,
      recommendation: 'Ensure indexable landing pages return HTTP 200 OK.',
      affectedUrl: rootPage.finalUrl,
    });
  }

  if (rootPage.redirectChain.length > 1) {
    issues.push({
      severity: 'warning',
      category: 'Technical SEO',
      code: 'REDIRECT_CHAIN',
      title: `Multi-hop redirect chain (${rootPage.redirectChain.length} hops)`,
      description: 'Multiple redirects add latency and dilute crawl efficiency.',
      recommendation: 'Point redirects directly to the final canonical destination in 1 hop.',
      affectedUrl: rootPage.requestedUrl,
    });
  }

  if (rootPage.robotsTxt.found) {
    if (rootPage.robotsTxt.disallowsAll) {
      issues.push({
        severity: 'critical',
        category: 'Technical SEO',
        code: 'ROBOTS_DISALLOW_ALL',
        title: 'robots.txt blocks all crawlers (Disallow: /)',
        description: 'Crawling stopped politely because robots.txt disallows root indexing.',
        recommendation: 'Remove "Disallow: /" if this website is intended for search engine indexing.',
      });
    } else {
      issues.push({
        severity: 'passed',
        category: 'Technical SEO',
        code: 'ROBOTS_FOUND',
        title: 'robots.txt present and crawlable',
        description: `robots.txt found with ${rootPage.robotsTxt.disallowRules.length} disallow rule(s).`,
        recommendation: 'Keep sitemap directives referenced inside robots.txt.',
      });
    }
  } else {
    issues.push({
      severity: 'warning',
      category: 'Technical SEO',
      code: 'ROBOTS_MISSING',
      title: 'robots.txt not found',
      description: 'No valid /robots.txt file returned HTTP 200.',
      recommendation: 'Publish a clean /robots.txt pointing to your XML sitemap.',
    });
  }

  if (rootPage.sitemapXml.found) {
    issues.push({
      severity: 'passed',
      category: 'Technical SEO',
      code: 'SITEMAP_FOUND',
      title: `XML Sitemap detected (${rootPage.sitemapXml.urlCount} entries)`,
      description: `Found at ${rootPage.sitemapXml.url}`,
      recommendation: 'Ensure only canonical, HTTP 200, indexable URLs are included in sitemaps.',
    });
  } else {
    issues.push({
      severity: 'warning',
      category: 'Technical SEO',
      code: 'SITEMAP_MISSING',
      title: 'XML Sitemap not detected',
      description: 'Could not locate /sitemap.xml or a Sitemap directive in robots.txt.',
      recommendation: 'Generate an XML sitemap and submit it to Google Search Console.',
    });
  }

  if (rootPage.canonicalUrl) {
    issues.push({
      severity: 'passed',
      category: 'Technical SEO',
      code: 'CANONICAL_OK',
      title: 'Canonical link tag present',
      description: `Canonical points to ${rootPage.canonicalUrl}`,
      recommendation: 'Verify canonical matches preferred WWW/HTTPS host.',
    });
  } else {
    issues.push({
      severity: 'warning',
      category: 'Technical SEO',
      code: 'CANONICAL_MISSING',
      title: 'Missing rel="canonical" tag',
      description: 'No canonical URL specified on the primary page.',
      recommendation: 'Add <link rel="canonical" href="..."> to prevent duplicate URL indexing.',
      affectedUrl: rootPage.finalUrl,
    });
  }

  if (brokenLinks.length > 0) {
    issues.push({
      severity: 'critical',
      category: 'Technical SEO',
      code: 'BROKEN_LINKS',
      title: `${brokenLinks.length} broken or unreachable link(s) detected`,
      description: brokenLinks.map((b) => `${b.url} (HTTP ${b.status})`).join(', '),
      recommendation: 'Update or remove broken internal and outbound links.',
    });
  } else if (linkCandidates.length > 0) {
    issues.push({
      severity: 'passed',
      category: 'Technical SEO',
      code: 'LINKS_HEALTHY',
      title: `Checked ${linkCandidates.length} sampled links — 0 broken`,
      description: 'All sampled internal and external links responded successfully.',
      recommendation: 'Periodically re-check outbound links during site audits.',
    });
  }

  // Duplicate Titles & Descriptions across crawled pages
  const titleCounts = new Map<string, number>();
  const descCounts = new Map<string, number>();
  for (const p of crawledInspections) {
    if (p.title) titleCounts.set(p.title.toLowerCase(), (titleCounts.get(p.title.toLowerCase()) ?? 0) + 1);
    if (p.metaDescription) {
      descCounts.set(p.metaDescription.toLowerCase(), (descCounts.get(p.metaDescription.toLowerCase()) ?? 0) + 1);
    }
  }
  const duplicateTitles = [...titleCounts.values()].filter((c) => c > 1).length;
  const duplicateDescriptions = [...descCounts.values()].filter((c) => c > 1).length;

  if (duplicateTitles > 0) {
    issues.push({
      severity: 'warning',
      category: 'On-Page SEO',
      code: 'DUPLICATE_TITLES',
      title: `${duplicateTitles} duplicate title tag(s) across crawled pages`,
      description: 'Multiple crawled URLs share identical <title> text.',
      recommendation: 'Write unique, keyword-focused <title> tags for every indexable page.',
    });
  }
  if (duplicateDescriptions > 0) {
    issues.push({
      severity: 'warning',
      category: 'On-Page SEO',
      code: 'DUPLICATE_DESCRIPTIONS',
      title: `${duplicateDescriptions} duplicate meta description(s) found`,
      description: 'Multiple crawled URLs share identical meta descriptions.',
      recommendation: 'Craft distinct meta descriptions summarizing each page value proposition.',
    });
  }

  // On-Page checks on primary URL
  if (!rootPage.title) {
    issues.push({
      severity: 'critical',
      category: 'On-Page SEO',
      code: 'TITLE_MISSING',
      title: 'Missing <title> tag',
      description: 'Primary page has no <title> element.',
      recommendation: 'Add a concise 45–60 character <title> tag including the primary topic.',
      affectedUrl: rootPage.finalUrl,
    });
  } else if (rootPage.title.length < 20 || rootPage.title.length > 68) {
    issues.push({
      severity: 'warning',
      category: 'On-Page SEO',
      code: 'TITLE_LENGTH',
      title: `Title length suboptimal (${rootPage.title.length} chars)`,
      description: `"${rootPage.title}" may appear truncated or under-descriptive in SERPs.`,
      recommendation: 'Aim for roughly 30–60 characters for clean SERP display.',
      affectedUrl: rootPage.finalUrl,
    });
  } else {
    issues.push({
      severity: 'passed',
      category: 'On-Page SEO',
      code: 'TITLE_OK',
      title: `Title tag optimized (${rootPage.title.length} chars)`,
      description: rootPage.title,
      recommendation: 'No action needed.',
    });
  }

  if (!rootPage.metaDescription) {
    issues.push({
      severity: 'warning',
      category: 'On-Page SEO',
      code: 'META_DESC_MISSING',
      title: 'Missing meta description',
      description: 'No <meta name="description"> tag found on primary URL.',
      recommendation: 'Add a 110–155 character meta description to improve organic CTR.',
      affectedUrl: rootPage.finalUrl,
    });
  } else {
    issues.push({
      severity: 'passed',
      category: 'On-Page SEO',
      code: 'META_DESC_OK',
      title: `Meta description present (${rootPage.metaDescription.length} chars)`,
      description: rootPage.metaDescription,
      recommendation: 'Ensure it aligns clearly with search intent.',
    });
  }

  if (rootPage.headings.h1.length === 0) {
    issues.push({
      severity: 'critical',
      category: 'On-Page SEO',
      code: 'H1_MISSING',
      title: 'No <h1> heading found',
      description: 'Primary page lacks a semantic <h1> heading.',
      recommendation: 'Add one clear <h1> heading describing the main page topic.',
      affectedUrl: rootPage.finalUrl,
    });
  } else if (rootPage.headings.h1.length > 1) {
    issues.push({
      severity: 'warning',
      category: 'On-Page SEO',
      code: 'MULTIPLE_H1',
      title: `Multiple <h1> tags (${rootPage.headings.h1.length})`,
      description: 'Found more than one <h1> heading on the landing page.',
      recommendation: 'Prefer a single primary <h1> and use <h2>–<h3> for subsections.',
      affectedUrl: rootPage.finalUrl,
    });
  } else {
    issues.push({
      severity: 'passed',
      category: 'On-Page SEO',
      code: 'H1_OK',
      title: 'Single clear <h1> heading present',
      description: rootPage.headings.h1[0],
      recommendation: 'No action needed.',
    });
  }

  if (rootPage.images.missingAlt > 0) {
    issues.push({
      severity: 'warning',
      category: 'On-Page SEO',
      code: 'IMG_ALT_MISSING',
      title: `${rootPage.images.missingAlt} of ${rootPage.images.total} image(s) missing alt text`,
      description: 'Missing alt attributes reduce accessibility and image SEO.',
      recommendation: 'Add descriptive alt attributes to meaningful images.',
    });
  }

  if (rootPage.structuredDataTypes.length > 0) {
    issues.push({
      severity: 'passed',
      category: 'On-Page SEO',
      code: 'SCHEMA_FOUND',
      title: `Structured data detected (${rootPage.structuredDataTypes.join(', ')})`,
      description: 'JSON-LD schema markup found on the page.',
      recommendation: 'Validate rich result eligibility regularly.',
    });
  } else {
    issues.push({
      severity: 'warning',
      category: 'On-Page SEO',
      code: 'SCHEMA_MISSING',
      title: 'No JSON-LD structured data found',
      description: 'Could not detect application/ld+json schema on the homepage.',
      recommendation: 'Add Organization, WebSite, or Article/Product JSON-LD schema.',
    });
  }

  // Performance & Mobile
  if (rootPage.viewport) {
    issues.push({
      severity: 'passed',
      category: 'Performance & Mobile',
      code: 'VIEWPORT_OK',
      title: 'Mobile viewport meta configured',
      description: rootPage.viewport,
      recommendation: 'No action needed.',
    });
  } else {
    issues.push({
      severity: 'critical',
      category: 'Performance & Mobile',
      code: 'VIEWPORT_MISSING',
      title: 'Missing mobile viewport meta tag',
      description: 'Page lacks <meta name="viewport"> for responsive mobile rendering.',
      recommendation: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
    });
  }

  if (rootPage.responseTimeMs > 1800) {
    issues.push({
      severity: 'warning',
      category: 'Performance & Mobile',
      code: 'SLOW_TTFB',
      title: `Slow server response (${rootPage.responseTimeMs}ms)`,
      description: 'Initial document fetch exceeded 1.8 seconds.',
      recommendation: 'Enable edge caching / CDN and optimize origin database queries.',
    });
  } else {
    issues.push({
      severity: 'passed',
      category: 'Performance & Mobile',
      code: 'FAST_TTFB',
      title: `Fast server response (${rootPage.responseTimeMs}ms)`,
      description: 'Initial document responded under 1.8s threshold.',
      recommendation: 'Monitor Core Web Vitals on slower mobile networks.',
    });
  }

  // Orphan sitemap signals (sitemap URLs not referenced from root internal links)
  const internalLinkSet = new Set(rootPage.links.internalUrls);
  const orphanSitemapCandidates = rootPage.sitemapXml.sampleUrls
    .filter((u) => u !== rootPage.finalUrl && !internalLinkSet.has(u))
    .slice(0, 10);

  // Compute transparent scoring
  const techIssues = issues.filter((i) => i.category === 'Technical SEO');
  const onPageIssues = issues.filter((i) => i.category === 'On-Page SEO');
  const perfIssues = issues.filter((i) => i.category === 'Performance & Mobile');

  const scoreGroup = (list: AuditIssueItem[], base = 100) => {
    let s = base;
    for (const item of list) {
      if (item.severity === 'critical') s -= 24;
      else if (item.severity === 'warning') s -= 9;
    }
    return Math.max(0, Math.min(100, s));
  };

  const technicalScore = scoreGroup(techIssues);
  const onPageScore = scoreGroup(onPageIssues);
  let performanceScore = scoreGroup(perfIssues);
  if (options?.pagespeed?.available && options.pagespeed.scores.performance !== null) {
    performanceScore = Math.round(
      performanceScore * 0.4 + options.pagespeed.scores.performance * 0.6,
    );
  }

  const healthScore = Math.round(
    technicalScore * 0.4 + onPageScore * 0.4 + performanceScore * 0.2,
  );

  const crawledPages: CrawledPageSummary[] = crawledInspections.map((p) => ({
    url: p.finalUrl,
    status: p.httpStatus,
    responseTimeMs: p.responseTimeMs,
    title: p.title,
    metaDescription: p.metaDescription,
    h1Count: p.headings.h1.length,
    wordCount: p.wordCount,
    imagesMissingAlt: p.images.missingAlt,
    canonicalUrl: p.canonicalUrl,
    noindex:
      (p.robotsMeta ?? '').toLowerCase().includes('noindex') ||
      (p.xRobotsTag ?? '').toLowerCase().includes('noindex'),
  }));

  return {
    targetUrl: rootPage.finalUrl,
    domain,
    healthScore,
    scoreBreakdown: {
      technicalScore,
      onPageScore,
      performanceScore,
      methodology:
        'Health Score = 40% Technical SEO + 40% On-Page SEO + 20% Performance/Mobile (penalizing Critical issues -24 pts and Warnings -9 pts per category, blended with PageSpeed Insights when available).',
    },
    summaryCounts: {
      critical: issues.filter((i) => i.severity === 'critical').length,
      warnings: issues.filter((i) => i.severity === 'warning').length,
      passed: issues.filter((i) => i.severity === 'passed').length,
      pagesCrawled: crawledPages.length,
      brokenLinksFound: brokenLinks.length,
      duplicateTitles,
      duplicateDescriptions,
    },
    robotsAllowed,
    robotsTxtFound: rootPage.robotsTxt.found,
    sitemapFound: rootPage.sitemapXml.found,
    sitemapUrlCount: rootPage.sitemapXml.urlCount,
    orphanSitemapCandidates,
    brokenLinks,
    crawledPages,
    issues,
    pagespeed: options?.pagespeed ?? null,
    disclaimer:
      'Basic HTML, HTTP, crawl, and PageSpeed checks inspect observable technical signals—they do not evaluate off-page authority or full Google Search ranking algorithms.',
    auditedAt: new Date().toISOString(),
  };
}
