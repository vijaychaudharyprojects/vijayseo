import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit, getOrComputeCached } from '../../../lib/cache/kv-cache';
import { ensureD1Schema, recordResearchActivity } from '../../../lib/db/d1';
import { lookupDnsRecords, type DnsLookupResult } from '../../../lib/providers/dns';
import { inspectWebsite, type HtmlPageInspection } from '../../../lib/providers/http-inspector';
import { lookupRdapDomain, type RdapDomainInfo } from '../../../lib/providers/rdap';
import { logStructured } from '../../../lib/providers/status';
import { detectTechnologies, type TechDetectionReport } from '../../../lib/providers/tech-detector';
import { resolveProviderCredential } from '../../../lib/providers/config-store';
import { sanitizeAndValidateUrl } from '../../../lib/security/url-guard';

export const prerender = false;

const DomainAnalyzeSchema = z.object({
  target: z.string().trim().min(1, 'Enter a domain or URL').max(2048),
  refresh: z.boolean().optional(),
});

export interface DomainAnalysisResponse {
  targetUrl: string;
  hostname: string;
  cached: boolean;
  analyzedAt: string;
  rdap: RdapDomainInfo;
  dns: DnsLookupResult;
  website: Omit<HtmlPageInspection, 'rawHtmlSample'>;
  technologies: TechDetectionReport;
  trafficSummary: {
    available: boolean;
    message: string;
    source: string;
  };
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = DomainAnalyzeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid input' },
      { status: 400 },
    );
  }

  const targetCheck = sanitizeAndValidateUrl(parsed.data.target);
  if (!targetCheck.ok) {
    return Response.json({ error: targetCheck.error }, { status: 400 });
  }

  const rl = await checkRateLimit(env.CACHE, 'domain-analyze', 60, 300);
  if (!rl.allowed) {
    return Response.json(
      { error: 'Rate limit reached. Wait a few moments before scanning more domains.' },
      { status: 429 },
    );
  }

  const { url, hostname } = targetCheck.target;
  const cacheKey = `domain:v1:${url.toLowerCase()}`;

  try {
    const cachedResult = await getOrComputeCached<DomainAnalysisResponse>(
      env.CACHE,
      cacheKey,
      1800,
      Boolean(parsed.data.refresh),
      async () => {
        const [rdap, dns, page, trafficCred] = await Promise.all([
          lookupRdapDomain(hostname),
          lookupDnsRecords(hostname),
          inspectWebsite(url, { includeRobotsAndSitemap: true }),
          resolveProviderCredential(env.DB, 'traffic-api'),
        ]);

        const technologies = detectTechnologies(page, dns);
        const { rawHtmlSample: _omit, ...websiteWithoutRawHtml } = page;

        return {
          targetUrl: url,
          hostname,
          cached: false,
          analyzedAt: new Date().toISOString(),
          rdap,
          dns,
          website: websiteWithoutRawHtml,
          technologies,
          trafficSummary: trafficCred.apiKey
            ? {
                available: false,
                message: 'Open Traffic Checker (/traffic) to run credentialed traffic intelligence queries.',
                source: 'Configured Traffic API',
              }
            : {
                available: false,
                message:
                  'Traffic intelligence data unavailable without a connected Traffic API or verified Search Console property.',
                source: 'None configured',
              },
        };
      },
    );

    const payload: DomainAnalysisResponse = {
      ...cachedResult.value,
      cached: cachedResult.cached,
    };

    if (env.DB && (await ensureD1Schema(env.DB))) {
      const domainId = hostname.toLowerCase();
      await env.DB.prepare(
        `INSERT INTO domains (id, domain, tld, created_date, expiry_date, registrar, latest_http_status, latest_title, technologies_json, last_analyzed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(domain) DO UPDATE SET
           tld = excluded.tld,
           created_date = COALESCE(excluded.created_date, domains.created_date),
           expiry_date = COALESCE(excluded.expiry_date, domains.expiry_date),
           registrar = COALESCE(excluded.registrar, domains.registrar),
           latest_http_status = excluded.latest_http_status,
           latest_title = excluded.latest_title,
           technologies_json = excluded.technologies_json,
           last_analyzed_at = excluded.last_analyzed_at`,
      )
        .bind(
          domainId,
          domainId,
          payload.rdap.tld,
          payload.rdap.creationDate,
          payload.rdap.expirationDate,
          payload.rdap.registrar,
          payload.website.httpStatus,
          payload.website.title,
          JSON.stringify(payload.technologies.detected.map((d) => d.name)),
          payload.analyzedAt,
        )
        .run()
        .catch(() => {});

      await env.DB.prepare(
        `INSERT INTO domain_history (id, domain, project_id, snapshot_json, source, confidence, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?)`,
      )
        .bind(
          crypto.randomUUID(),
          domainId,
          JSON.stringify(payload).slice(0, 65000),
          'RDAP + DoH + HTTP Inspector',
          payload.website.httpStatus > 0 ? 'high' : 'medium',
          payload.analyzedAt,
        )
        .run()
        .catch(() => {});

      await recordResearchActivity(env.DB, {
        toolType: 'domain',
        target: hostname,
        toolHref: `/domain?q=${encodeURIComponent(url)}`,
        summaryText: `HTTP ${payload.website.httpStatus} · Age ${payload.rdap.age?.formatted ?? 'Unavailable'} · ${payload.technologies.detected.length} techs`,
        dataOrigin: 'public_observable',
        confidence: payload.website.httpStatus > 0 ? 'high' : 'medium',
        source: 'RDAP + DoH + Edge HTTP Inspector',
      });
    }

    logStructured('info', 'domain_analyzed', {
      hostname,
      httpStatus: payload.website.httpStatus,
      cached: payload.cached,
    });

    return Response.json(payload);
  } catch (error) {
    logStructured('error', 'domain_analyze_failed', {
      hostname,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return Response.json(
      { error: 'Failed to analyze domain.' },
      { status: 500 },
    );
  }
};
