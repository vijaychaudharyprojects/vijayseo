import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit } from '../../../lib/cache/kv-cache';
import { recordResearchActivity } from '../../../lib/db/d1';
import { resolveProviderCredential } from '../../../lib/providers/config-store';
import { inspectWebsite } from '../../../lib/providers/http-inspector';
import { extractDomainOnly } from '../../../lib/security/url-guard';

export const prerender = false;

const BacklinkSchema = z.object({
  domain: z.string().trim().min(1).max(255),
  importedRows: z
    .array(
      z.object({
        sourceUrl: z.string(),
        targetUrl: z.string().optional(),
        anchorText: z.string().optional(),
        followType: z.enum(['follow', 'nofollow']).optional(),
      }),
    )
    .max(500)
    .optional(),
});

export interface BacklinkRow {
  sourceUrl: string;
  sourceDomain: string;
  targetUrl: string;
  anchorText: string;
  followType: 'follow' | 'nofollow';
}

export interface BacklinksApiResponse {
  domain: string;
  mode: 'provider_api' | 'imported_dataset' | 'public_outbound_only';
  providerConfigured: boolean;
  statusMessage: string;
  limitationNotice: string;
  summary: {
    totalLinks: number;
    referringDomains: number;
    followCount: number;
    nofollowCount: number;
  };
  topAnchors: { anchor: string; count: number }[];
  topTargets: { targetUrl: string; count: number }[];
  links: BacklinkRow[];
  checkedAt: string;
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = BacklinkSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Enter a valid domain.' }, { status: 400 });
  }

  const check = extractDomainOnly(parsed.data.domain);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  const rl = await checkRateLimit(env.CACHE, 'backlinks', 40, 300);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit reached.' }, { status: 429 });
  }

  const domain = check.domain;
  const cred = await resolveProviderCredential(env.DB, 'backlink-api');
  const limitationNotice =
    'Crawling a website does not discover the web-wide inbound backlink graph. Complete inbound link intelligence requires a dedicated Backlink Provider API or an imported backlink CSV dataset.';

  // 1. User-imported backlink dataset
  if (parsed.data.importedRows && parsed.data.importedRows.length > 0) {
    const links: BacklinkRow[] = parsed.data.importedRows.map((row) => {
      let srcDom = '';
      try {
        srcDom = new URL(row.sourceUrl).hostname;
      } catch {
        srcDom = row.sourceUrl.split('/')[0] ?? '';
      }
      return {
        sourceUrl: row.sourceUrl,
        sourceDomain: srcDom,
        targetUrl: row.targetUrl || `https://${domain}/`,
        anchorText: row.anchorText || '(No anchor text)',
        followType: row.followType ?? 'follow',
      };
    });

    const refDomains = new Set(links.map((l) => l.sourceDomain).filter(Boolean));
    const anchorCounts = new Map<string, number>();
    const targetCounts = new Map<string, number>();
    for (const l of links) {
      anchorCounts.set(l.anchorText, (anchorCounts.get(l.anchorText) ?? 0) + 1);
      targetCounts.set(l.targetUrl, (targetCounts.get(l.targetUrl) ?? 0) + 1);
    }

    await recordResearchActivity(env.DB, {
      toolType: 'competitor',
      target: domain,
      toolHref: `/backlinks?q=${encodeURIComponent(domain)}`,
      summaryText: `Imported ${links.length} backlinks (${refDomains.size} referring domains)`,
      dataOrigin: 'actual_provider',
      confidence: 'high',
      source: 'User Imported Backlink CSV',
    });

    return Response.json({
      domain,
      mode: 'imported_dataset',
      providerConfigured: Boolean(cred.apiKey),
      statusMessage: `Analyzed ${links.length} imported backlink rows across ${refDomains.size} referring domains.`,
      limitationNotice,
      summary: {
        totalLinks: links.length,
        referringDomains: refDomains.size,
        followCount: links.filter((l) => l.followType === 'follow').length,
        nofollowCount: links.filter((l) => l.followType === 'nofollow').length,
      },
      topAnchors: [...anchorCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([anchor, count]) => ({ anchor, count })),
      topTargets: [...targetCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([targetUrl, count]) => ({ targetUrl, count })),
      links: links.slice(0, 150),
      checkedAt: new Date().toISOString(),
    } satisfies BacklinksApiResponse);
  }

  // 2. Configured Backlink Provider API
  if (cred.apiKey && cred.endpointUrl) {
    try {
      const endpoint = cred.endpointUrl.replace('{domain}', encodeURIComponent(domain));
      const res = await fetch(endpoint, {
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: `Bearer ${cred.apiKey}`,
          Accept: 'application/json',
        },
      });
      if (res.ok) {
        const json = (await res.json()) as { links?: BacklinkRow[]; totalBacklinks?: number; referringDomains?: number };
        const links = Array.isArray(json.links) ? json.links : [];
        return Response.json({
          domain,
          mode: 'provider_api',
          providerConfigured: true,
          statusMessage: `Backlink profile retrieved from configured provider (${new URL(endpoint).hostname}).`,
          limitationNotice,
          summary: {
            totalLinks: json.totalBacklinks ?? links.length,
            referringDomains: json.referringDomains ?? new Set(links.map((l) => l.sourceDomain)).size,
            followCount: links.filter((l) => l.followType === 'follow').length,
            nofollowCount: links.filter((l) => l.followType === 'nofollow').length,
          },
          topAnchors: [],
          topTargets: [],
          links: links.slice(0, 150),
          checkedAt: new Date().toISOString(),
        } satisfies BacklinksApiResponse);
      }
      await res.body?.cancel().catch(() => {});
    } catch {
      // Fall through to honest unavailable/outbound mode
    }
  }

  // 3. No provider & no CSV -> inspect publicly discoverable outbound links from target page (explicitly labelled!)
  const page = await inspectWebsite(`https://${domain}`, { includeRobotsAndSitemap: false });
  const outboundRows: BacklinkRow[] = page.links.externalUrls.map((targetUrl) => {
    let destDom = '';
    try {
      destDom = new URL(targetUrl).hostname;
    } catch {
      destDom = '';
    }
    return {
      sourceUrl: page.finalUrl,
      sourceDomain: destDom,
      targetUrl,
      anchorText: '(Discovered outbound link on homepage)',
      followType: 'follow',
    };
  });

  return Response.json({
    domain,
    mode: 'public_outbound_only',
    providerConfigured: false,
    statusMessage:
      'Inbound backlink intelligence is unavailable because no Backlink API key is configured and no CSV dataset was uploaded. Below are publicly discoverable outbound links found on the domain homepage for reference.',
    limitationNotice,
    summary: {
      totalLinks: outboundRows.length,
      referringDomains: 0,
      followCount: outboundRows.length,
      nofollowCount: 0,
    },
    topAnchors: [],
    topTargets: [],
    links: outboundRows,
    checkedAt: new Date().toISOString(),
  } satisfies BacklinksApiResponse);
};
