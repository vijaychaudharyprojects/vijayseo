export interface CachedResult<T> {
  value: T;
  cached: boolean;
  cachedAt: string;
}

export async function getKvCached<T>(
  kv: KVNamespace | undefined,
  key: string,
): Promise<CachedResult<T> | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(key, 'json');
    if (!raw || typeof raw !== 'object') return null;
    const envelope = raw as { value?: T; cachedAt?: string };
    if (envelope.value === undefined) return null;
    return {
      value: envelope.value,
      cached: true,
      cachedAt: envelope.cachedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function setKvCached<T>(
  kv: KVNamespace | undefined,
  key: string,
  value: T,
  ttlSeconds: number,
): Promise<void> {
  if (!kv) return;
  const safeTtl = Math.max(60, Math.min(86400 * 7, Math.round(ttlSeconds)));
  try {
    await kv.put(
      key,
      JSON.stringify({ value, cachedAt: new Date().toISOString() }),
      { expirationTtl: safeTtl },
    );
  } catch {
    // Graceful no-op if KV write hits quota or dev error
  }
}

export async function getOrComputeCached<T>(
  kv: KVNamespace | undefined,
  key: string,
  ttlSeconds: number,
  bypassCache: boolean,
  compute: () => Promise<T>,
): Promise<CachedResult<T>> {
  if (!bypassCache) {
    const hit = await getKvCached<T>(kv, key);
    if (hit) return hit;
  }
  const value = await compute();
  await setKvCached(kv, key, value, ttlSeconds);
  return {
    value,
    cached: false,
    cachedAt: new Date().toISOString(),
  };
}

export async function checkRateLimit(
  kv: KVNamespace | undefined,
  bucket: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number }> {
  if (!kv) return { allowed: true, remaining: maxRequests };
  const key = `rl:${bucket}`;
  try {
    const currentRaw = await kv.get(key);
    const current = currentRaw ? Number(currentRaw) || 0 : 0;
    if (current >= maxRequests) {
      return { allowed: false, remaining: 0 };
    }
    await kv.put(key, String(current + 1), {
      expirationTtl: Math.max(60, windowSeconds),
    });
    return { allowed: true, remaining: Math.max(0, maxRequests - current - 1) };
  } catch {
    return { allowed: true, remaining: maxRequests };
  }
}
