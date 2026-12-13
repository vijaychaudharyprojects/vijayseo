import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { resolveProviderCredential } from '../../../lib/providers/config-store';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const cred = await resolveProviderCredential(env.DB, 'search-console');
  const clientId = cred.apiKey || cred.extra.clientId;
  const clientSecret =
    (env as unknown as Record<string, string | undefined>).GSC_CLIENT_SECRET ||
    cred.extra.clientSecret;

  if (!clientId || !clientSecret) {
    return Response.json(
      {
        error:
          'Google Search Console OAuth Client ID and Client Secret must be configured in API Settings or Worker Secrets first.',
      },
      { status: 400 },
    );
  }

  const redirectUri = `${url.origin}/api/gsc/callback`;
  const state = crypto.randomUUID();
  if (env.CACHE) {
    await env.CACHE.put(`gsc_state:${state}`, '1', { expirationTtl: 600 });
  }

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/webmasters.readonly');
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);

  return Response.redirect(authUrl.toString(), 302);
};
