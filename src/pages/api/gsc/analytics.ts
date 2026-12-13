import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { resolveProviderCredential } from '../../../lib/providers/config-store';

export const prerender = false;

const GscQuerySchema = z.object({
  siteUrl: z.string().min(1),
  days: z.number().int().min(7).max(90).default(28),
  dimension: z.enum(['query', 'page', 'country', 'device']).default('query'),
});

export const GET: APIRoute = async () => {
  const cred = await resolveProviderCredential(env.DB, 'search-console');
  const accessToken = cred.extra.accessToken;
  if (!accessToken) {
    return Response.json({
      connected: false,
      sites: [],
      message: 'Google Search Console OAuth is not connected yet.',
    });
  }

  const res = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return Response.json({
      connected: false,
      sites: [],
      message: `Search Console API returned HTTP ${res.status}. Reconnect OAuth in API Settings.`,
    });
  }
  const data = (await res.json()) as { siteEntry?: Array<{ siteUrl: string; permissionLevel: string }> };
  return Response.json({
    connected: true,
    sites: data.siteEntry ?? [],
  });
};

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = GscQuerySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid Search Console query' }, { status: 400 });
  }

  const cred = await resolveProviderCredential(env.DB, 'search-console');
  const accessToken = cred.extra.accessToken;
  if (!accessToken) {
    return Response.json(
      { error: 'Google Search Console OAuth is not connected.' },
      { status: 401 },
    );
  }

  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - parsed.data.days * 86400_000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  const apiRes = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(parsed.data.siteUrl)}/searchAnalytics/query`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        startDate: fmt(startDate),
        endDate: fmt(endDate),
        dimensions: [parsed.data.dimension],
        rowLimit: 50,
      }),
    },
  );

  if (!apiRes.ok) {
    return Response.json(
      { error: `Search Console returned HTTP ${apiRes.status}` },
      { status: apiRes.status },
    );
  }

  const json = await apiRes.json();
  return Response.json({
    provenance: {
      origin: 'first_party_verified',
      confidence: 'high',
      source: 'Google Search Console OAuth (Verified Property)',
      fetchedAt: new Date().toISOString(),
    },
    data: json,
  });
};
