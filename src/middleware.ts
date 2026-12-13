import { defineMiddleware } from 'astro:middleware';
import { env } from 'cloudflare:workers';
import {
  getAuthConfigState,
  parseCookieValue,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from './lib/security/auth';

const PUBLIC_PATHS = [
  '/login',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/health',
  '/favicon.webp',
  '/logo.webp',
  '/logo-icon.webp',
];

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;

  if (
    pathname.startsWith('/_astro/') ||
    PUBLIC_PATHS.some((p) => pathname === p)
  ) {
    const res = await next();
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.headers.set('X-Frame-Options', 'SAMEORIGIN');
    return res;
  }

  const envRec = env as unknown as Record<string, unknown>;
  const authState = await getAuthConfigState(envRec, env.DB);

  if (authState.enabled) {
    const token = parseCookieValue(
      context.request.headers.get('cookie'),
      SESSION_COOKIE_NAME,
    );
    const valid = token
      ? await verifySessionToken(token, authState.signingSecret)
      : false;

    if (!valid) {
      if (pathname.startsWith('/api/')) {
        return Response.json(
          { error: 'Authentication required. Unlock workspace at /login.' },
          { status: 401 },
        );
      }
      return context.redirect(
        `/login?next=${encodeURIComponent(pathname + context.url.search)}`,
      );
    }
  }

  const response = await next();
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  return response;
});
