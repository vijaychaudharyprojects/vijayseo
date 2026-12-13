import type { MetricProvenance } from '../types/seo';

export interface PageSpeedReport {
  available: boolean;
  strategy: 'mobile' | 'desktop';
  scores: {
    performance: number | null;
    seo: number | null;
    accessibility: number | null;
    bestPractices: number | null;
  };
  vitals: {
    lcp: string | null;
    cls: string | null;
    fcp: string | null;
    tbt: string | null;
    ttfb: string | null;
  };
  resourceSummary: {
    totalByteWeightKb: number | null;
    requestCount: number | null;
  };
  error?: string;
  provenance: MetricProvenance;
}

export async function runPageSpeedInsights(
  targetUrl: string,
  apiKey?: string,
  strategy: 'mobile' | 'desktop' = 'mobile',
): Promise<PageSpeedReport> {
  const nowIso = new Date().toISOString();
  const params = new URLSearchParams({
    url: targetUrl,
    strategy,
  });
  params.append('category', 'performance');
  params.append('category', 'seo');
  params.append('category', 'accessibility');
  params.append('category', 'best-practices');
  if (apiKey) {
    params.set('key', apiKey);
  }

  const endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`;

  try {
    const res = await fetch(endpoint, {
      signal: AbortSignal.timeout(18000),
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return {
        available: false,
        strategy,
        scores: { performance: null, seo: null, accessibility: null, bestPractices: null },
        vitals: { lcp: null, cls: null, fcp: null, tbt: null, ttfb: null },
        resourceSummary: { totalByteWeightKb: null, requestCount: null },
        error:
          res.status === 429
            ? 'PageSpeed Insights keyless quota temporarily rate-limited (HTTP 429). Add PAGESPEED_API_KEY in API Settings.'
            : `PageSpeed Insights returned HTTP ${res.status}`,
        provenance: {
          origin: 'unavailable',
          confidence: 'insufficient',
          source: 'Google PageSpeed Insights v5',
          fetchedAt: nowIso,
        },
      };
    }

    const json = (await res.json()) as {
      lighthouseResult?: {
        categories?: Record<string, { score?: number }>;
        audits?: Record<
          string,
          {
            displayValue?: string;
            numericValue?: number;
            details?: { items?: Array<{ transferSize?: number; requestCount?: number }> };
          }
        >;
      };
    };

    const cats = json.lighthouseResult?.categories ?? {};
    const audits = json.lighthouseResult?.audits ?? {};
    const toPct = (v?: number) =>
      typeof v === 'number' ? Math.round(v * 100) : null;

    const totalWeightAudit = audits['total-byte-weight'];
    const totalKb =
      typeof totalWeightAudit?.numericValue === 'number'
        ? Math.round(totalWeightAudit.numericValue / 1024)
        : null;

    const diagItems = audits['diagnostics']?.details?.items;
    const reqCount =
      Array.isArray(diagItems) && typeof diagItems[0]?.requestCount === 'number'
        ? diagItems[0].requestCount
        : null;

    return {
      available: true,
      strategy,
      scores: {
        performance: toPct(cats.performance?.score),
        seo: toPct(cats.seo?.score),
        accessibility: toPct(cats.accessibility?.score),
        bestPractices: toPct(cats['best-practices']?.score),
      },
      vitals: {
        lcp: audits['largest-contentful-paint']?.displayValue ?? null,
        cls: audits['cumulative-layout-shift']?.displayValue ?? null,
        fcp: audits['first-contentful-paint']?.displayValue ?? null,
        tbt: audits['total-blocking-time']?.displayValue ?? null,
        ttfb: audits['server-response-time']?.displayValue ?? null,
      },
      resourceSummary: {
        totalByteWeightKb: totalKb,
        requestCount: reqCount,
      },
      provenance: {
        origin: 'actual_provider',
        confidence: 'high',
        source: 'Google PageSpeed Insights API v5',
        fetchedAt: nowIso,
      },
    };
  } catch (err) {
    return {
      available: false,
      strategy,
      scores: { performance: null, seo: null, accessibility: null, bestPractices: null },
      vitals: { lcp: null, cls: null, fcp: null, tbt: null, ttfb: null },
      resourceSummary: { totalByteWeightKb: null, requestCount: null },
      error: err instanceof Error ? err.message : 'PageSpeed Insights request failed',
      provenance: {
        origin: 'unavailable',
        confidence: 'insufficient',
        source: 'Google PageSpeed Insights v5',
        fetchedAt: nowIso,
      },
    };
  }
}
