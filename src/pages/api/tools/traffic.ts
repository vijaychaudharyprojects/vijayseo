import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit, getOrComputeCached } from '../../../lib/cache/kv-cache';
import { recordResearchActivity } from '../../../lib/db/d1';
import { resolveProviderCredential } from '../../../lib/providers/config-store';
import { lookupDnsRecords } from '../../../lib/providers/dns';
import { inspectWebsite } from '../../../lib/providers/http-inspector';
import { lookupRdapDomain } from '../../../lib/providers/rdap';
import { detectTechnologies } from '../../../lib/providers/tech-detector';
import { extractDomainOnly } from '../../../lib/security/url-guard';

export const prerender = false;

const TrafficSchema = z.object({
  domain: z.string().trim().min(1).max(255),
});

export interface TrafficApiResponse {
  domain: string;
  dataAvailable: boolean;
  statusMessage: string;
  dataSource: string;
  lastUpdated: string;
  metrics: {
    estimatedMonthlyOrganicTraffic: number | null;
    estimatedTotalVisits: number | null;
    organicKeywordsCount: number | null;
    paidKeywordsCount: number | null;
    trafficTrend: { period: string; visits: number }[];
    topCountries: { country: string; sharePct: number }[];
    topPages: { url: string; sharePct: number }[];
    sources: { channel: string; sharePct: number }[];
    competitors: string[];
  } | null;
  publicSignalsAlternative: {
    disclaimer: string;
    domainAge: string | null;
    registrar: string | null;
    httpStatus: number;
    responseTimeMs: number;
    sitemapUrlCount: number;
    cdnOrServer: string[];
    wordCount: number;
    structuredDataTypes: string[];
  };
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = TrafficSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Enter a valid domain name.' },
      { status: 400 },
    );
  }

  const check = extractDomainOnly(parsed.data.domain);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  const rl = await checkRateLimit(env.CACHE, 'traffic', 50, 300);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit reached.' }, { status: 429 });
  }

  const domain = check.domain;
  const trafficCred = await resolveProviderCredential(env.DB, 'traffic-api');
  const nowIso = new Date().toISOString();

  // Optional third-party traffic provider integration when credentials are configured
  let providerMetrics: TrafficApiResponse['metrics'] = null;
  let dataAvailable = false;
  let dataSource = 'None configured';
  let statusMessage = 'Traffic intelligence data unavailable.';

  if (trafficCred.apiKey && trafficCred.endpointUrl) {
    try {
      const targetEndpoint = trafficCred.endpointUrl.replace(
        '{domain}',
        encodeURIComponent(domain),
      );
      const res = await fetch(targetEndpoint, {
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: `Bearer ${trafficCred.apiKey}`,
          Accept: 'application/json',
        },
      });
      if (res.ok) {
        const json = (await res.json()) as Record<string, unknown>;
        providerMetrics = {
          estimatedMonthlyOrganicTraffic:
            typeof json.organicTraffic === 'number' ? json.organicTraffic : null,
          estimatedTotalVisits:
            typeof json.totalVisits === 'number' ? json.totalVisits : null,
          organicKeywordsCount:
            typeof json.organicKeywords === 'number' ? json.organicKeywords : null,
          paidKeywordsCount:
            typeof json.paidKeywords === 'number' ? json.paidKeywords : null,
          trafficTrend: Array.isArray(json.trend) ? (json.trend as { period: string; visits: number }[]) : [],
          topCountries: Array.isArray(json.countries) ? (json.countries as { country: string; sharePct: number }[]) : [],
          topPages: Array.isArray(json.topPages) ? (json.topPages as { url: string; sharePct: number }[]) : [],
          sources: Array.isArray(json.sources) ? (json.sources as { channel: string; sharePct: number }[]) : [],
          competitors: Array.isArray(json.competitors) ? (json.competitors as string[]) : [],
        };
        dataAvailable = true;
        dataSource = `Configured Traffic API (${new URL(targetEndpoint).hostname})`;
        statusMessage = 'Estimated traffic intelligence retrieved from configured provider.';
      } else {
        await res.body?.cancel().catch(() => {});
        statusMessage = `Traffic intelligence provider returned HTTP ${res.status}.`;
      }
    } catch {
      statusMessage = 'Traffic intelligence provider request failed.';
    }
  }

  const publicSignals = await getOrComputeCached(
    env.CACHE,
    `traffic-public:v1:${domain}`,
    1800,
    false,
    async () => {
      const [rdap, dns, page] = await Promise.all([
        lookupRdapDomain(domain),
        lookupDnsRecords(domain),
        inspectWebsite(`https://${domain}`, { includeRobotsAndSitemap: true }),
      ]);
      const tech = detectTechnologies(page, dns);
      return {
        disclaimer:
          'Public infrastructure signals only—this is NOT actual visitor traffic or click volume.',
        domainAge: rdap.age?.formatted ?? null,
        registrar: rdap.registrar,
        httpStatus: page.httpStatus,
        responseTimeMs: page.responseTimeMs,
        sitemapUrlCount: page.sitemapXml.urlCount,
        cdnOrServer: tech.detected
          .filter((t) => t.category === 'CDN / Hosting' || t.category === 'Server')
          .map((t) => t.name),
        wordCount: page.wordCount,
        structuredDataTypes: page.structuredDataTypes,
      };
    },
  );

  await recordResearchActivity(env.DB, {
    toolType: 'competitor',
    target: domain,
    toolHref: `/traffic?q=${encodeURIComponent(domain)}`,
    summaryText: dataAvailable
      ? `Traffic data from ${dataSource}`
      : 'Traffic provider unavailable · Public signals shown',
    dataOrigin: dataAvailable ? 'estimated' : 'unavailable',
    confidence: dataAvailable ? 'medium' : 'insufficient',
    source: dataSource,
  });

  const payload: TrafficApiResponse = {
    domain,
    dataAvailable,
    statusMessage,
    dataSource,
    lastUpdated: nowIso,
    metrics: providerMetrics,
    publicSignalsAlternative: publicSignals.value,
  };

  return Response.json(payload);
};
