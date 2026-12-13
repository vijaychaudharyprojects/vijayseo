import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit, getOrComputeCached } from '../../../lib/cache/kv-cache';
import { recordResearchActivity } from '../../../lib/db/d1';
import { lookupRdapDomain, type RdapDomainInfo } from '../../../lib/providers/rdap';
import { logStructured } from '../../../lib/providers/status';
import { extractDomainOnly } from '../../../lib/security/url-guard';

export const prerender = false;

const DomainAgeSchema = z.object({
  domains: z.array(z.string().trim().min(1)).min(1).max(25),
  refresh: z.boolean().optional(),
});

export interface DomainAgeBatchItem {
  input: string;
  ok: boolean;
  error?: string;
  cached?: boolean;
  rdap?: RdapDomainInfo;
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = DomainAgeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Provide 1 to 25 domains.' },
      { status: 400 },
    );
  }

  const rl = await checkRateLimit(env.CACHE, 'domain-age', 80, 300);
  if (!rl.allowed) {
    return Response.json(
      { error: 'Rate limit reached for RDAP queries. Please try again shortly.' },
      { status: 429 },
    );
  }

  const { domains: items, refresh } = parsed.data;
  const results: DomainAgeBatchItem[] = new Array(items.length);
  const concurrency = 4;
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      const raw = items[current];
      const domainCheck = extractDomainOnly(raw);
      if (!domainCheck.ok) {
        results[current] = { input: raw, ok: false, error: domainCheck.error };
        continue;
      }

      const cached = await getOrComputeCached<RdapDomainInfo>(
        env.CACHE,
        `rdap:v1:${domainCheck.domain}`,
        86400,
        Boolean(refresh),
        () => lookupRdapDomain(domainCheck.domain),
      );

      results[current] = {
        input: raw,
        ok: true,
        cached: cached.cached,
        rdap: cached.value,
      };
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );

  if (items.length === 1 && results[0]?.ok && results[0].rdap) {
    const r = results[0].rdap;
    await recordResearchActivity(env.DB, {
      toolType: 'domain',
      target: r.apexDomain,
      toolHref: `/domain-age?q=${encodeURIComponent(r.apexDomain)}`,
      summaryText: r.age
        ? `Age: ${r.age.formatted} (Registered ${r.creationDate?.slice(0, 10) ?? ''})`
        : 'RDAP creation date unavailable',
      dataOrigin: r.provenance.origin,
      confidence: r.provenance.confidence,
      source: r.provenance.source,
    });
  }

  logStructured('info', 'domain_age_lookup', { count: items.length });
  return Response.json({
    results,
    checkedAt: new Date().toISOString(),
  });
};
