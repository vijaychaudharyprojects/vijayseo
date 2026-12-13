import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit, getOrComputeCached } from '../../../lib/cache/kv-cache';
import { recordResearchActivity } from '../../../lib/db/d1';
import { lookupDnsRecords } from '../../../lib/providers/dns';
import { inspectWebsite } from '../../../lib/providers/http-inspector';
import { logStructured } from '../../../lib/providers/status';
import { detectTechnologies, type TechDetectionReport } from '../../../lib/providers/tech-detector';
import { sanitizeAndValidateUrl } from '../../../lib/security/url-guard';

export const prerender = false;

const TechRequestSchema = z.object({
  target: z.string().trim().min(1).max(2048),
  refresh: z.boolean().optional(),
});

export interface TechStackResponse {
  targetUrl: string;
  hostname: string;
  httpStatus: number;
  responseTimeMs: number;
  serverHeader: string | null;
  generatorMeta: string | null;
  technologies: TechDetectionReport;
  cached: boolean;
  checkedAt: string;
  error?: string;
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = TechRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Enter a valid URL or domain.' },
      { status: 400 },
    );
  }

  const check = sanitizeAndValidateUrl(parsed.data.target);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  const rl = await checkRateLimit(env.CACHE, 'tech-stack', 80, 300);
  if (!rl.allowed) {
    return Response.json(
      { error: 'Rate limit reached. Please retry in a few moments.' },
      { status: 429 },
    );
  }

  const { url, hostname } = check.target;
  const cachedRes = await getOrComputeCached<TechStackResponse>(
    env.CACHE,
    `tech:v1:${url.toLowerCase()}`,
    3600,
    Boolean(parsed.data.refresh),
    async () => {
      const [page, dns] = await Promise.all([
        inspectWebsite(url, { includeRobotsAndSitemap: false }),
        lookupDnsRecords(hostname),
      ]);
      const technologies = detectTechnologies(page, dns);
      return {
        targetUrl: page.finalUrl || url,
        hostname,
        httpStatus: page.httpStatus,
        responseTimeMs: page.responseTimeMs,
        serverHeader: page.headers['server'] ?? null,
        generatorMeta: page.generator,
        technologies,
        cached: false,
        checkedAt: new Date().toISOString(),
        error: page.error,
      };
    },
  );

  const payload = { ...cachedRes.value, cached: cachedRes.cached };

  await recordResearchActivity(env.DB, {
    toolType: 'domain',
    target: hostname,
    toolHref: `/tech-stack?q=${encodeURIComponent(url)}`,
    summaryText: `${payload.technologies.detected.length} detected, ${payload.technologies.possible.length} possible technologies`,
    dataOrigin: 'public_observable',
    confidence: payload.httpStatus > 0 ? 'high' : 'low',
    source: 'HTTP Headers + HTML Signatures + DNS',
  });

  logStructured('info', 'tech_stack_checked', {
    hostname,
    detected: payload.technologies.detected.length,
  });

  return Response.json(payload);
};
