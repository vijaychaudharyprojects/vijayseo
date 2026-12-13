import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { resolveProviderCredential, saveProviderConfig } from '../../../lib/providers/config-store';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const err = url.searchParams.get('error');

  if (err) {
    return Response.redirect(`/settings?gsc=error&reason=${encodeURIComponent(err)}`, 302);
  }
  if (!code || !state) {
    return Response.redirect('/settings?gsc=error&reason=missing_code', 302);
  }

  if (env.CACHE) {
    const validState = await env.CACHE.get(`gsc_state:${state}`);
    if (!validState) {
      return Response.redirect('/settings?gsc=error&reason=invalid_state', 302);
    }
    await env.CACHE.delete(`gsc_state:${state}`);
  }

  const cred = await resolveProviderCredential(env.DB, 'search-console');
  const clientId = cred.apiKey || cred.extra.clientId;
  const clientSecret =
    (env as unknown as Record<string, string | undefined>).GSC_CLIENT_SECRET ||
    cred.extra.clientSecret;

  if (!clientId || !clientSecret) {
    return Response.redirect('/settings?gsc=error&reason=missing_credentials', 302);
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: `${url.origin}/api/gsc/callback`,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    return Response.redirect('/settings?gsc=error&reason=token_exchange_failed', 302);
  }

  const tokens = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
  };

  await saveProviderConfig(env.DB, {
    providerId: 'search-console',
    extra: {
      accessToken: tokens.access_token ?? '',
      refreshToken: tokens.refresh_token ?? cred.extra.refreshToken ?? '',
      connectedAt: new Date().toISOString(),
    },
  });

  return Response.redirect('/settings?gsc=connected', 302);
};
