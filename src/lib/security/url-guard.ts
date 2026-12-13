import { z } from 'zod';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.arpa', '.lan', '.home'];

const DOMAIN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export interface NormalizedTarget {
  url: string;
  hostname: string;
  origin: string;
  protocol: 'http:' | 'https:';
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIpv6(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare.includes(':')) return false;
  if (bare === '::' || bare === '::1') return true;
  if (bare.startsWith('::ffff:')) {
    const mapped = bare.slice(7);
    if (isBlockedIpv4(mapped)) return true;
    // Handle hex-encoded IPv4 mapped form e.g. ::ffff:7f00:1
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      if (isBlockedIpv4(dotted)) return true;
    }
  }
  const firstSegment = bare.split(':')[0];
  if (firstSegment) {
    const val = parseInt(firstSegment, 16);
    if (!Number.isNaN(val)) {
      // fc00::/7 (Unique Local Address)
      if ((val & 0xfe00) === 0xfc00) return true;
      // fe80::/10 (Link-local)
      if ((val & 0xffc0) === 0xfe80) return true;
      // ff00::/8 (Multicast)
      if ((val & 0xff00) === 0xff00) return true;
    }
  }
  return false;
}

export function isValidPublicHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalized || normalized.length > 253) return false;
  if (BLOCKED_HOSTNAMES.has(normalized)) return false;
  if (BLOCKED_SUFFIXES.some((suffix) => normalized.endsWith(suffix))) return false;
  if (isBlockedIpv4(normalized) || isBlockedIpv6(normalized)) return false;
  // Disallow raw IPv4 or bracketed IPv6 targets altogether for SEO domain analysis
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(normalized) || normalized.includes(':')) {
    return false;
  }
  const labels = normalized.split('.');
  if (labels.length < 2) return false;
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || /^\d+$/.test(tld)) return false;
  return labels.every((label) => DOMAIN_LABEL_REGEX.test(label));
}

export function sanitizeAndValidateUrl(rawInput: string): {
  ok: true;
  target: NormalizedTarget;
} | {
  ok: false;
  error: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a domain or website URL.' };
  }
  if (trimmed.length > 2048) {
    return { ok: false, error: 'URL exceeds maximum length of 2048 characters.' };
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Invalid domain or URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP and HTTPS protocols are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs containing embedded credentials are not allowed.' };
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, error: 'Only standard HTTP (80) and HTTPS (443) ports are allowed.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!isValidPublicHostname(hostname)) {
    return {
      ok: false,
      error: 'Private, loopback, local, IP-literal, or invalid hostnames are blocked for security.',
    };
  }

  return {
    ok: true,
    target: {
      url: parsed.toString(),
      hostname,
      origin: parsed.origin,
      protocol: parsed.protocol,
    },
  };
}

export function extractDomainOnly(rawInput: string): {
  ok: true;
  domain: string;
} | {
  ok: false;
  error: string;
} {
  const result = sanitizeAndValidateUrl(rawInput);
  if (!result.ok) return result;
  return { ok: true, domain: result.target.hostname };
}

export const SafeUrlInputSchema = z
  .string()
  .trim()
  .min(1, 'Enter a domain or URL')
  .max(2048, 'Input is too long')
  .transform((value, ctx) => {
    const res = sanitizeAndValidateUrl(value);
    if (!res.ok) {
      ctx.addIssue({
        code: 'custom',
        message: res.error,
      });
      return z.NEVER;
    }
    return res.target;
  });

export const SafeKeywordInputSchema = z
  .string()
  .trim()
  .min(1, 'Enter a seed keyword')
  .max(200, 'Keyword must be 200 characters or fewer');
