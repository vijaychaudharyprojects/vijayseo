import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import {
  getAuthConfigState,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyWorkspacePin,
} from '../../../lib/security/auth';

export const prerender = false;

const LoginSchema = z.object({
  pin: z.string().min(1).max(200),
});

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ ok: false, error: 'Passphrase is required.' }, { status: 400 });
  }

  const envRec = env as unknown as Record<string, unknown>;
  const authState = await getAuthConfigState(envRec, env.DB);
  if (!authState.enabled) {
    return Response.json({ ok: true, unlocked: true });
  }

  const ok = await verifyWorkspacePin(parsed.data.pin, envRec, env.DB);
  if (!ok) {
    return Response.json({ ok: false, error: 'Incorrect passphrase.' }, { status: 401 });
  }

  const token = await signSessionToken(authState.signingSecret);
  const isHttps = new URL(request.url).protocol === 'https:';
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  if (isHttps) cookieParts.push('Secure');

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': cookieParts.join('; '),
    },
  });
};
