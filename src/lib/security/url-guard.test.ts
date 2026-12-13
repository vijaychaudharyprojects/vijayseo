import { describe, expect, it } from 'vitest';
import {
  extractDomainOnly,
  isValidPublicHostname,
  sanitizeAndValidateUrl,
} from './url-guard';

describe('url-guard SSRF & domain validation', () => {
  it('accepts valid public domains and normalizes to https', () => {
    const res = sanitizeAndValidateUrl('cloudflare.com');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.target.hostname).toBe('cloudflare.com');
      expect(res.target.url).toBe('https://cloudflare.com/');
    }
  });

  it('preserves explicit http or https paths', () => {
    const res = sanitizeAndValidateUrl('https://vijayseo.pages.dev/docs?a=1');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.target.hostname).toBe('vijayseo.pages.dev');
      expect(res.target.protocol).toBe('https:');
    }
  });

  it('blocks non-HTTP(S) protocols', () => {
    for (const bad of ['file:///etc/passwd', 'ftp://example.com', 'javascript:alert(1)']) {
      const res = sanitizeAndValidateUrl(bad);
      expect(res.ok).toBe(false);
    }
  });

  it('blocks localhost, local suffixes, and metadata hosts', () => {
    for (const host of [
      'http://localhost',
      'http://localhost:8787',
      'http://sub.localhost',
      'http://service.internal',
      'http://printer.local',
      'http://metadata.google.internal/computeMetadata/v1/',
    ]) {
      const res = sanitizeAndValidateUrl(host);
      expect(res.ok).toBe(false);
    }
  });

  it('blocks loopback, private RFC1918, CGNAT, and link-local IPs including numeric forms', () => {
    for (const ip of [
      'http://127.0.0.1',
      'http://10.0.0.1',
      'http://172.16.0.5',
      'http://192.168.1.1',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1',
      'http://2130706433', // 127.0.0.1 decimal
      'http://0x7f000001', // 127.0.0.1 hex
      'http://[::1]',
      'http://[::ffff:127.0.0.1]',
      'http://[fe80::1]',
      'http://[fc00::1]',
    ]) {
      const res = sanitizeAndValidateUrl(ip);
      expect(res.ok).toBe(false);
    }
  });

  it('rejects embedded userinfo and non-standard ports', () => {
    expect(sanitizeAndValidateUrl('https://user:pass@example.com').ok).toBe(false);
    expect(sanitizeAndValidateUrl('https://example.com:8443').ok).toBe(false);
  });

  it('extractDomainOnly returns normalized hostname', () => {
    const res = extractDomainOnly('https://Example.COM/blog');
    expect(res).toEqual({ ok: true, domain: 'example.com' });
    expect(isValidPublicHostname('sub.domain.co.in')).toBe(true);
    expect(isValidPublicHostname('127.0.0.1')).toBe(false);
  });
});
