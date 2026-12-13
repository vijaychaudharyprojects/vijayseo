import type { MetricProvenance } from '../types/seo';

const MULTI_PART_TLDS = new Set([
  'co.in',
  'org.in',
  'net.in',
  'gov.in',
  'ac.in',
  'edu.in',
  'firm.in',
  'gen.in',
  'ind.in',
  'co.uk',
  'org.uk',
  'me.uk',
  'ac.uk',
  'gov.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'co.nz',
  'co.jp',
  'com.br',
  'com.sg',
  'com.my',
  'com.pk',
  'co.za',
]);

export interface DomainAgeBreakdown {
  years: number;
  months: number;
  days: number;
  totalDays: number;
  formatted: string;
}

export interface RdapDomainInfo {
  domain: string;
  apexDomain: string;
  tld: string;
  creationDate: string | null;
  expirationDate: string | null;
  lastUpdatedDate: string | null;
  age: DomainAgeBreakdown | null;
  registrar: string | null;
  status: string[];
  nameservers: string[];
  rdapEndpointUsed: string | null;
  distinctionNote: string;
  provenance: MetricProvenance;
}

export function extractApexDomain(hostname: string): {
  apexDomain: string;
  tld: string;
} {
  const clean = hostname.toLowerCase().replace(/\.+$/, '');
  const parts = clean.split('.');
  if (parts.length <= 2) {
    return {
      apexDomain: clean,
      tld: parts[parts.length - 1] ?? '',
    };
  }
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return {
      apexDomain: parts.slice(-3).join('.'),
      tld: lastTwo,
    };
  }
  return {
    apexDomain: lastTwo,
    tld: parts[parts.length - 1] ?? '',
  };
}

export function computeExactDomainAge(
  creationIso: string,
  referenceDate: Date = new Date(),
): DomainAgeBreakdown | null {
  const start = new Date(creationIso);
  if (Number.isNaN(start.getTime()) || start > referenceDate) return null;

  let years = referenceDate.getUTCFullYear() - start.getUTCFullYear();
  let months = referenceDate.getUTCMonth() - start.getUTCMonth();
  let days = referenceDate.getUTCDate() - start.getUTCDate();

  if (days < 0) {
    months -= 1;
    const prevMonthEnd = new Date(
      Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 0),
    );
    days += prevMonthEnd.getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalDays = Math.floor(
    (referenceDate.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );

  const formatted = `${years}y ${months}m ${days}d`;
  return { years, months, days, totalDays, formatted };
}

interface RdapRawPayload {
  ldhName?: string;
  status?: string[];
  events?: Array<{ eventAction?: string; eventDate?: string }>;
  nameservers?: Array<{ ldhName?: string }>;
  entities?: Array<{
    roles?: string[];
    vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>];
    publicIds?: Array<{ type?: string; identifier?: string }>;
  }>;
}

function parseRegistrarName(payload: RdapRawPayload): string | null {
  if (!Array.isArray(payload.entities)) return null;
  const registrarEntity = payload.entities.find(
    (e) => Array.isArray(e.roles) && e.roles.includes('registrar'),
  );
  if (!registrarEntity) return null;

  const vcard = registrarEntity.vcardArray?.[1];
  if (Array.isArray(vcard)) {
    const fnEntry = vcard.find((row) => row[0] === 'fn');
    if (fnEntry && typeof fnEntry[3] === 'string' && fnEntry[3].trim()) {
      return fnEntry[3].trim();
    }
    const orgEntry = vcard.find((row) => row[0] === 'org');
    if (orgEntry && typeof orgEntry[3] === 'string' && orgEntry[3].trim()) {
      return orgEntry[3].trim();
    }
  }
  return null;
}

function getCandidateRdapUrls(apexDomain: string, tld: string): string[] {
  const encoded = encodeURIComponent(apexDomain);
  const candidates: string[] = [];
  const topTld = tld.split('.').pop() ?? tld;
  // Query direct authoritative registry first for common TLDs to avoid rdap.org redirect/timeout latency
  if (topTld === 'in') {
    candidates.push(`https://rdap.nixiregistry.in/rdap/domain/${encoded}`);
  } else if (topTld === 'com') {
    candidates.push(`https://rdap.verisign.com/com/v1/domain/${encoded}`);
  } else if (topTld === 'net') {
    candidates.push(`https://rdap.verisign.com/net/v1/domain/${encoded}`);
  } else if (topTld === 'org') {
    candidates.push(`https://rdap.publicinterestregistry.org/rdap/domain/${encoded}`);
  } else if (topTld === 'dev' || topTld === 'app' || topTld === 'page') {
    candidates.push(`https://pubapi.registry.google/rdap/domain/${encoded}`);
  }
  candidates.push(`https://rdap.org/domain/${encoded}`);
  return candidates;
}

export async function lookupRdapDomain(hostname: string): Promise<RdapDomainInfo> {
  const { apexDomain, tld } = extractApexDomain(hostname);
  const nowIso = new Date().toISOString();
  const distinctionNote =
    'Domain registration date reflects registry creation via RDAP—not necessarily the first website launch date or archived appearance.';

  const endpoints = getCandidateRdapUrls(apexDomain, tld);
  let lastError = 'RDAP endpoint did not return registration details.';

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
        headers: {
          Accept: 'application/rdap+json, application/json',
          'User-Agent': 'VijaySEO-RDAPClient/1.0',
        },
      });

      if (!res.ok) {
        lastError = `RDAP returned HTTP ${res.status}`;
        await res.body?.cancel().catch(() => {});
        continue;
      }

      const data = (await res.json()) as RdapRawPayload;
      const events = Array.isArray(data.events) ? data.events : [];
      const regEvent = events.find(
        (e) => e.eventAction === 'registration' || e.eventAction === 'registered',
      );
      const expEvent = events.find(
        (e) => e.eventAction === 'expiration' || e.eventAction === 'soft expiration',
      );
      const updEvent = events.find(
        (e) =>
          e.eventAction === 'last changed' ||
          e.eventAction === 'last update of RDAP database',
      );

      const creationDate = regEvent?.eventDate ?? null;
      const expirationDate = expEvent?.eventDate ?? null;
      const lastUpdatedDate = updEvent?.eventDate ?? null;
      const age = creationDate ? computeExactDomainAge(creationDate) : null;
      const registrar = parseRegistrarName(data);
      const status = Array.isArray(data.status) ? data.status : [];
      const nameservers = Array.isArray(data.nameservers)
        ? data.nameservers
            .map((ns) => ns.ldhName?.toLowerCase())
            .filter((x): x is string => Boolean(x))
        : [];

      const hasCoreDates = Boolean(creationDate);

      return {
        domain: hostname,
        apexDomain,
        tld,
        creationDate,
        expirationDate,
        lastUpdatedDate,
        age,
        registrar,
        status,
        nameservers,
        rdapEndpointUsed: endpoint,
        distinctionNote,
        provenance: {
          origin: hasCoreDates ? 'public_observable' : 'unavailable',
          confidence: hasCoreDates ? 'high' : 'insufficient',
          source: `Public RDAP (${new URL(endpoint).hostname})`,
          fetchedAt: nowIso,
          note: hasCoreDates
            ? undefined
            : 'Registry response omitted or redacted creation date.',
        },
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'RDAP fetch failed';
    }
  }

  return {
    domain: hostname,
    apexDomain,
    tld,
    creationDate: null,
    expirationDate: null,
    lastUpdatedDate: null,
    age: null,
    registrar: null,
    status: [],
    nameservers: [],
    rdapEndpointUsed: null,
    distinctionNote,
    provenance: {
      origin: 'unavailable',
      confidence: 'insufficient',
      source: 'Public RDAP',
      fetchedAt: nowIso,
      note: `RDAP registration data unavailable (${lastError}). Registry may be privacy-redacted, rate-limited, or lack RDAP support.`,
    },
  };
}
