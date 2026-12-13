import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit } from '../../../lib/cache/kv-cache';
import { ensureD1Schema, recordResearchActivity } from '../../../lib/db/d1';
import { lookupDnsRecords } from '../../../lib/providers/dns';
import { inspectWebsite } from '../../../lib/providers/http-inspector';
import { lookupRdapDomain } from '../../../lib/providers/rdap';
import { detectTechnologies } from '../../../lib/providers/tech-detector';
import { extractDomainOnly } from '../../../lib/security/url-guard';

export const prerender = false;

const CompetitorSchema = z.object({
  myDomain: z.string().trim().min(1).max(255),
  competitorDomain: z.string().trim().min(1).max(255),
});

export interface CompetitorSnapshot {
  domain: string;
  ageFormatted: string | null;
  creationDate: string | null;
  registrar: string | null;
  httpStatus: number;
  responseTimeMs: number;
  httpsEnabled: boolean;
  title: string | null;
  metaDescription: string | null;
  h1Count: number;
  h2Count: number;
  wordCount: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  internalLinks: number;
  externalLinks: number;
  sitemapUrls: number;
  robotsFound: boolean;
  schemaTypes: string[];
  technologies: string[];
  onPageScore: number;
  estimatedTrafficNote: string;
}

function computeBasicOnPageHealth(page: Awaited<ReturnType<typeof inspectWebsite>>): number {
  if (page.httpStatus === 0) return 0;
  let score = 0;
  if (page.httpsEnabled) score += 15;
  if (page.httpStatus >= 200 && page.httpStatus < 300) score += 15;
  if (page.title && page.title.length >= 15 && page.title.length <= 70) score += 15;
  else if (page.title) score += 8;
  if (page.metaDescription && page.metaDescription.length >= 50 && page.metaDescription.length <= 165) score += 15;
  else if (page.metaDescription) score += 8;
  if (page.headings.h1.length === 1) score += 10;
  else if (page.headings.h1.length > 0) score += 5;
  if (page.canonicalUrl) score += 10;
  if (page.viewport) score += 5;
  if (page.robotsTxt.found) score += 5;
  if (page.sitemapXml.found) score += 5;
  if (page.structuredDataTypes.length > 0) score += 5;
  return Math.min(100, score);
}

async function inspectCompetitorSite(domain: string): Promise<CompetitorSnapshot> {
  const [rdap, dns, page] = await Promise.all([
    lookupRdapDomain(domain),
    lookupDnsRecords(domain),
    inspectWebsite(`https://${domain}`, { includeRobotsAndSitemap: true }),
  ]);
  const tech = detectTechnologies(page, dns);

  return {
    domain,
    ageFormatted: rdap.age?.formatted ?? null,
    creationDate: rdap.creationDate?.slice(0, 10) ?? null,
    registrar: rdap.registrar,
    httpStatus: page.httpStatus,
    responseTimeMs: page.responseTimeMs,
    httpsEnabled: page.httpsEnabled,
    title: page.title,
    metaDescription: page.metaDescription,
    h1Count: page.headings.h1.length,
    h2Count: page.headings.h2.length,
    wordCount: page.wordCount,
    imagesTotal: page.images.total,
    imagesMissingAlt: page.images.missingAlt,
    internalLinks: page.links.internalCount,
    externalLinks: page.links.externalCount,
    sitemapUrls: page.sitemapXml.urlCount,
    robotsFound: page.robotsTxt.found,
    schemaTypes: page.structuredDataTypes,
    technologies: tech.detected.map((t) => t.name),
    onPageScore: computeBasicOnPageHealth(page),
    estimatedTrafficNote: 'Traffic / Backlinks require configured provider or verified GSC.',
  };
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = CompetitorSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Provide both your domain and a competitor domain.' },
      { status: 400 },
    );
  }

  const myCheck = extractDomainOnly(parsed.data.myDomain);
  const compCheck = extractDomainOnly(parsed.data.competitorDomain);
  if (!myCheck.ok) return Response.json({ error: `My domain: ${myCheck.error}` }, { status: 400 });
  if (!compCheck.ok) return Response.json({ error: `Competitor: ${compCheck.error}` }, { status: 400 });

  const rl = await checkRateLimit(env.CACHE, 'competitors', 40, 300);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit reached.' }, { status: 429 });
  }

  const [primary, competitor] = await Promise.all([
    inspectCompetitorSite(myCheck.domain),
    inspectCompetitorSite(compCheck.domain),
  ]);

  const result = {
    primary,
    competitor,
    comparedAt: new Date().toISOString(),
  };

  if (env.DB && (await ensureD1Schema(env.DB))) {
    await env.DB.prepare(
      `INSERT INTO competitor_comparisons (id, project_id, primary_domain, competitor_domain, comparison_json, created_at)
       VALUES (?, NULL, ?, ?, ?, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        primary.domain,
        competitor.domain,
        JSON.stringify(result).slice(0, 60000),
        result.comparedAt,
      )
      .run()
      .catch(() => {});

    await recordResearchActivity(env.DB, {
      toolType: 'competitor',
      target: `${primary.domain} vs ${competitor.domain}`,
      toolHref: `/competitors?my=${encodeURIComponent(primary.domain)}&comp=${encodeURIComponent(competitor.domain)}`,
      summaryText: `On-page score ${primary.onPageScore} vs ${competitor.onPageScore}`,
      dataOrigin: 'public_observable',
      confidence: 'high',
      source: 'RDAP + DoH + HTTP Inspector',
    });
  }

  return Response.json(result);
};
