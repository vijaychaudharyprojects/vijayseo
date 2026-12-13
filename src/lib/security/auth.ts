import { ensureD1Schema } from '../db/d1';

export const SESSION_COOKIE_NAME = 'vijayseo_session';

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPinWithSalt(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(`${saltHex}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

export function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export async function constantTimeCompare(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const subtleWithTiming = crypto.subtle as unknown as {
    timingSafeEqual?: (left: ArrayBuffer, right: ArrayBuffer) => boolean;
  };
  if (typeof subtleWithTiming.timingSafeEqual === 'function') {
    return subtleWithTiming.timingSafeEqual(hashA, hashB);
  }
  const viewA = new Uint8Array(hashA);
  const viewB = new Uint8Array(hashB);
  let diff = viewA.length ^ viewB.length;
  for (let i = 0; i < viewA.length; i++) {
    diff |= viewA[i] ^ (viewB[i] ?? 0);
  }
  return diff === 0;
}

async function deriveSigningKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signSessionToken(
  secret: string,
  ttlSeconds = 60 * 60 * 24 * 7,
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const nonce = crypto.randomUUID();
  const payload = `${exp}.${nonce}`;
  const key = await deriveSigningKey(secret);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payload),
  );
  return `${payload}.${toHex(signature)}`;
}

export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sigHex] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000) || !nonce) {
    return false;
  }
  const payload = `${expStr}.${nonce}`;
  const key = await deriveSigningKey(secret);
  const expectedSig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payload),
  );
  return constantTimeCompare(sigHex, toHex(expectedSig));
}

export interface AuthConfigState {
  enabled: boolean;
  source: 'env' | 'd1' | 'none';
  signingSecret: string;
}

export async function getAuthConfigState(
  envRecord: Record<string, unknown>,
  db: D1Database | undefined,
): Promise<AuthConfigState> {
  const envPin =
    typeof envRecord.APP_ACCESS_PIN === 'string' && envRecord.APP_ACCESS_PIN.trim()
      ? envRecord.APP_ACCESS_PIN.trim()
      : undefined;
  const envSigningSecret =
    typeof envRecord.SESSION_SIGNING_SECRET === 'string' &&
    envRecord.SESSION_SIGNING_SECRET.trim()
      ? envRecord.SESSION_SIGNING_SECRET.trim()
      : undefined;

  if (envPin) {
    return {
      enabled: true,
      source: 'env',
      signingSecret: envSigningSecret ?? `vijayseo:${envPin}`,
    };
  }

  if (db && (await ensureD1Schema(db))) {
    try {
      const user = await db
        .prepare('SELECT pin_hash FROM users WHERE id = ?')
        .bind('owner')
        .first<{ pin_hash: string | null }>();
      if (user?.pin_hash) {
        return {
          enabled: true,
          source: 'd1',
          signingSecret: envSigningSecret ?? `vijayseo:${user.pin_hash}`,
        };
      }
    } catch {
      // Ignore query failure
    }
  }

  return {
    enabled: false,
    source: 'none',
    signingSecret: envSigningSecret ?? 'vijayseo-local',
  };
}

export async function verifyWorkspacePin(
  candidatePin: string,
  envRecord: Record<string, unknown>,
  db: D1Database | undefined,
): Promise<boolean> {
  const envPin =
    typeof envRecord.APP_ACCESS_PIN === 'string' && envRecord.APP_ACCESS_PIN.trim()
      ? envRecord.APP_ACCESS_PIN.trim()
      : undefined;

  if (envPin) {
    return constantTimeCompare(candidatePin, envPin);
  }

  if (db && (await ensureD1Schema(db))) {
    const user = await db
      .prepare('SELECT pin_hash, pin_salt FROM users WHERE id = ?')
      .bind('owner')
      .first<{ pin_hash: string | null; pin_salt: string | null }>();
    if (user?.pin_hash && user?.pin_salt) {
      const candidateHash = await hashPinWithSalt(candidatePin, user.pin_salt);
      return constantTimeCompare(candidateHash, user.pin_hash);
    }
  }

  return false;
}

export async function setD1WorkspacePin(
  db: D1Database | undefined,
  newPin: string | null,
): Promise<boolean> {
  if (!db || !(await ensureD1Schema(db))) return false;
  const now = new Date().toISOString();
  if (!newPin) {
    await db
      .prepare('UPDATE users SET pin_hash = NULL, pin_salt = NULL, updated_at = ? WHERE id = ?')
      .bind(now, 'owner')
      .run();
    return true;
  }
  const salt = generateSaltHex();
  const hash = await hashPinWithSalt(newPin, salt);
  await db
    .prepare(
      `INSERT INTO users (id, display_name, pin_hash, pin_salt, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET pin_hash = excluded.pin_hash, pin_salt = excluded.pin_salt, updated_at = excluded.updated_at`,
    )
    .bind('owner', 'Personal Workspace', hash, salt, now, now)
    .run();
  return true;
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}
