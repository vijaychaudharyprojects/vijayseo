import { sanitizeAndValidateUrl } from './url-guard';

export interface RedirectHop {
  url: string;
  status: number;
  location?: string;
}

export interface SafeFetchResult {
  ok: boolean;
  finalUrl: string;
  finalHostname: string;
  status: number;
  statusText: string;
  responseTimeMs: number;
  redirectChain: RedirectHop[];
  headers: Record<string, string>;
  body: string;
  truncated: boolean;
  error?: string;
}

const DEFAULT_USER_AGENT =
  'VijaySEO-ResearchBot/1.0 (+https://vijayseo.pages.dev; respectful-single-request)';

async function readStreamWithLimit(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!body) return { text: '', truncated: false };
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        const remaining = maxBytes - total;
        if (remaining > 0) {
          chunks.push(value.slice(0, remaining));
          total += remaining;
        }
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(combined);
  return { text, truncated };
}

export async function safeFetchWithRedirects(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    maxRedirects?: number;
    maxBytes?: number;
    accept?: string;
    method?: 'GET' | 'HEAD';
  },
): Promise<SafeFetchResult> {
  const timeoutMs = options?.timeoutMs ?? 10000;
  const maxRedirects = options?.maxRedirects ?? 6;
  const maxBytes = options?.maxBytes ?? 1_200_000;
  const method = options?.method ?? 'GET';

  const initial = sanitizeAndValidateUrl(rawUrl);
  if (!initial.ok) {
    return {
      ok: false,
      finalUrl: rawUrl,
      finalHostname: '',
      status: 0,
      statusText: 'Blocked',
      responseTimeMs: 0,
      redirectChain: [],
      headers: {},
      body: '',
      truncated: false,
      error: initial.error,
    };
  }

  let currentUrl = initial.target.url;
  let currentHostname = initial.target.hostname;
  const redirectChain: RedirectHop[] = [];
  const startedAt = Date.now();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    try {
      const res = await fetch(currentUrl, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept:
            options?.accept ??
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-IN,en;q=0.9',
        },
      });

      const isRedirect =
        res.status >= 300 && res.status < 400 && res.headers.has('location');

      if (isRedirect) {
        const rawLocation = res.headers.get('location') ?? '';
        await res.body?.cancel().catch(() => {});
        const resolved = new URL(rawLocation, currentUrl).toString();
        redirectChain.push({
          url: currentUrl,
          status: res.status,
          location: resolved,
        });

        const nextCheck = sanitizeAndValidateUrl(resolved);
        if (!nextCheck.ok) {
          return {
            ok: false,
            finalUrl: currentUrl,
            finalHostname: currentHostname,
            status: res.status,
            statusText: 'Redirect Blocked',
            responseTimeMs: Date.now() - startedAt,
            redirectChain,
            headers: {},
            body: '',
            truncated: false,
            error: `Redirect destination blocked: ${nextCheck.error}`,
          };
        }

        currentUrl = nextCheck.target.url;
        currentHostname = nextCheck.target.hostname;
        continue;
      }

      const headers: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });

      const contentType = headers['content-type'] ?? '';
      const shouldReadBody =
        method !== 'HEAD' &&
        (contentType === '' ||
          contentType.includes('text/') ||
          contentType.includes('json') ||
          contentType.includes('xml') ||
          contentType.includes('javascript') ||
          contentType.includes('xhtml'));

      let body = '';
      let truncated = false;
      if (shouldReadBody) {
        const readRes = await readStreamWithLimit(res.body, maxBytes);
        body = readRes.text;
        truncated = readRes.truncated;
      } else {
        await res.body?.cancel().catch(() => {});
      }

      return {
        ok: res.ok,
        finalUrl: currentUrl,
        finalHostname: currentHostname,
        status: res.status,
        statusText: res.statusText,
        responseTimeMs: Date.now() - startedAt,
        redirectChain,
        headers,
        body,
        truncated,
      };
    } catch (err) {
      return {
        ok: false,
        finalUrl: currentUrl,
        finalHostname: currentHostname,
        status: 0,
        statusText: 'Fetch Error',
        responseTimeMs: Date.now() - startedAt,
        redirectChain,
        headers: {},
        body: '',
        truncated: false,
        error: err instanceof Error ? err.message : 'Network fetch failed',
      };
    }
  }

  return {
    ok: false,
    finalUrl: currentUrl,
    finalHostname: currentHostname,
    status: 0,
    statusText: 'Too Many Redirects',
    responseTimeMs: Date.now() - startedAt,
    redirectChain,
    headers: {},
    body: '',
    truncated: false,
    error: `Exceeded maximum of ${maxRedirects} redirect hops.`,
  };
}
