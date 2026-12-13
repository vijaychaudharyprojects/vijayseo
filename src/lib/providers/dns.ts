import type { MetricProvenance } from '../types/seo';

export interface DnsRecordEntry {
  type: string;
  name: string;
  data: string;
  ttl: number;
}

export interface DnsLookupResult {
  hostname: string;
  a: string[];
  aaaa: string[];
  cname: string[];
  mx: { priority: number; exchange: string }[];
  ns: string[];
  txt: string[];
  soa: string[];
  dmarc: string[];
  hasSpf: boolean;
  hasDmarc: boolean;
  provenance: MetricProvenance;
}

interface DohJsonResponse {
  Status?: number;
  Answer?: Array<{
    name?: string;
    type?: number;
    TTL?: number;
    data?: string;
  }>;
}

async function queryDohRecord(name: string, type: string): Promise<string[]> {
  const endpoints = [
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(5000),
        headers: {
          Accept: 'application/dns-json',
        },
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        continue;
      }
      const json = (await res.json()) as DohJsonResponse;
      if (!Array.isArray(json.Answer)) return [];
      return json.Answer.map((ans) => (ans.data ?? '').replace(/^"|"$/g, '').trim()).filter(
        Boolean,
      );
    } catch {
      // Try secondary DoH resolver
    }
  }
  return [];
}

export async function lookupDnsRecords(hostname: string): Promise<DnsLookupResult> {
  const apexOrHost = hostname.toLowerCase().replace(/\.+$/, '');
  const nowIso = new Date().toISOString();

  const [a, aaaa, cname, mxRaw, ns, txt, soa, dmarc] = await Promise.all([
    queryDohRecord(apexOrHost, 'A'),
    queryDohRecord(apexOrHost, 'AAAA'),
    queryDohRecord(apexOrHost, 'CNAME'),
    queryDohRecord(apexOrHost, 'MX'),
    queryDohRecord(apexOrHost, 'NS'),
    queryDohRecord(apexOrHost, 'TXT'),
    queryDohRecord(apexOrHost, 'SOA'),
    queryDohRecord(`_dmarc.${apexOrHost}`, 'TXT'),
  ]);

  const mx = mxRaw
    .map((line) => {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2) {
        return {
          priority: Number(parts[0]) || 0,
          exchange: parts.slice(1).join(' ').replace(/\.+$/, ''),
        };
      }
      return { priority: 0, exchange: line };
    })
    .sort((x, y) => x.priority - y.priority);

  const hasSpf = txt.some((t) => t.toLowerCase().includes('v=spf1'));
  const hasDmarc = dmarc.some((t) => t.toLowerCase().includes('v=dmarc1'));

  const totalCount =
    a.length + aaaa.length + cname.length + mx.length + ns.length + txt.length + soa.length;

  return {
    hostname: apexOrHost,
    a,
    aaaa,
    cname: cname.map((c) => c.replace(/\.+$/, '')),
    mx,
    ns: ns.map((n) => n.replace(/\.+$/, '').toLowerCase()),
    txt,
    soa,
    dmarc,
    hasSpf,
    hasDmarc,
    provenance: {
      origin: totalCount > 0 ? 'public_observable' : 'unavailable',
      confidence: totalCount > 0 ? 'high' : 'insufficient',
      source: 'DNS-over-HTTPS (Cloudflare / Google)',
      fetchedAt: nowIso,
      note:
        totalCount > 0
          ? undefined
          : 'No public DNS answers returned for this hostname.',
    },
  };
}
