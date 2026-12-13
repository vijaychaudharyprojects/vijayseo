import { env } from 'cloudflare:workers';
import { ensureD1Schema } from '../db/d1';

export interface StoredProviderConfig {
  providerId: string;
  enabled: boolean;
  hasKey: boolean;
  maskedKey: string | null;
  source: 'env' | 'd1' | 'none';
  endpointUrl: string | null;
  extra: Record<string, string>;
  updatedAt: string | null;
}

export interface ResolvedProviderCredential {
  apiKey?: string;
  endpointUrl?: string;
  extra: Record<string, string>;
  source: 'env' | 'd1' | 'none';
}

function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

function readEnvStr(key: string): string | undefined {
  const rec = env as unknown as Record<string, unknown>;
  const val = rec[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

const ENV_KEY_MAP: Record<string, string[]> = {
  pagespeed: ['PAGESPEED_API_KEY'],
  'search-console': ['GSC_CLIENT_ID', 'GSC_CLIENT_SECRET'],
  'google-ads': ['KEYWORD_PROVIDER_API_KEY', 'GOOGLE_ADS_DEVELOPER_TOKEN'],
  'serp-api': ['SERP_API_KEY'],
  'traffic-api': ['TRAFFIC_API_KEY'],
  'backlink-api': ['BACKLINK_API_KEY'],
};

export async function getAllMaskedProviderConfigs(
  db: D1Database | undefined,
): Promise<StoredProviderConfig[]> {
  const rows = new Map<
    string,
    {
      enabled: number;
      api_key: string | null;
      endpoint_url: string | null;
      extra_json: string | null;
      updated_at: string;
    }
  >();

  if (db && (await ensureD1Schema(db))) {
    try {
      const res = await db
        .prepare('SELECT provider_id, enabled, api_key, endpoint_url, extra_json, updated_at FROM provider_configs')
        .all<{
          provider_id: string;
          enabled: number;
          api_key: string | null;
          endpoint_url: string | null;
          extra_json: string | null;
          updated_at: string;
        }>();
      for (const r of res.results) {
        rows.set(r.provider_id, r);
      }
    } catch {
      // Ignore query errors
    }
  }

  return Object.keys(ENV_KEY_MAP).map((providerId) => {
    const envKeys = ENV_KEY_MAP[providerId] ?? [];
    const envVal = envKeys.map((k) => readEnvStr(k)).find(Boolean);
    const dbRow = rows.get(providerId);
    let extra: Record<string, string> = {};
    if (dbRow?.extra_json) {
      try {
        extra = JSON.parse(dbRow.extra_json) as Record<string, string>;
      } catch {
        extra = {};
      }
    }

    if (envVal) {
      return {
        providerId,
        enabled: true,
        hasKey: true,
        maskedKey: maskSecret(envVal),
        source: 'env',
        endpointUrl: dbRow?.endpoint_url ?? null,
        extra,
        updatedAt: dbRow?.updated_at ?? null,
      };
    }

    if (dbRow?.api_key) {
      return {
        providerId,
        enabled: dbRow.enabled === 1,
        hasKey: true,
        maskedKey: maskSecret(dbRow.api_key),
        source: 'd1',
        endpointUrl: dbRow.endpoint_url ?? null,
        extra,
        updatedAt: dbRow.updated_at,
      };
    }

    return {
      providerId,
      enabled: false,
      hasKey: false,
      maskedKey: null,
      source: 'none',
      endpointUrl: dbRow?.endpoint_url ?? null,
      extra,
      updatedAt: dbRow?.updated_at ?? null,
    };
  });
}

export async function resolveProviderCredential(
  db: D1Database | undefined,
  providerId: string,
): Promise<ResolvedProviderCredential> {
  const envKeys = ENV_KEY_MAP[providerId] ?? [];
  const envVal = envKeys.map((k) => readEnvStr(k)).find(Boolean);

  let dbRow:
    | {
        enabled: number;
        api_key: string | null;
        endpoint_url: string | null;
        extra_json: string | null;
      }
    | null = null;

  if (db && (await ensureD1Schema(db))) {
    try {
      dbRow = await db
        .prepare('SELECT enabled, api_key, endpoint_url, extra_json FROM provider_configs WHERE provider_id = ?')
        .bind(providerId)
        .first();
    } catch {
      dbRow = null;
    }
  }

  let extra: Record<string, string> = {};
  if (dbRow?.extra_json) {
    try {
      extra = JSON.parse(dbRow.extra_json) as Record<string, string>;
    } catch {
      extra = {};
    }
  }

  if (envVal) {
    return {
      apiKey: envVal,
      endpointUrl: dbRow?.endpoint_url ?? undefined,
      extra,
      source: 'env',
    };
  }

  if (dbRow?.api_key && dbRow.enabled === 1) {
    return {
      apiKey: dbRow.api_key,
      endpointUrl: dbRow.endpoint_url ?? undefined,
      extra,
      source: 'd1',
    };
  }

  return { extra, source: 'none' };
}

export async function saveProviderConfig(
  db: D1Database | undefined,
  input: {
    providerId: string;
    apiKey?: string | null;
    clearKey?: boolean;
    endpointUrl?: string | null;
    extra?: Record<string, string>;
  },
): Promise<boolean> {
  if (!db || !(await ensureD1Schema(db))) return false;
  const now = new Date().toISOString();
  const existing = await db
    .prepare('SELECT api_key, extra_json FROM provider_configs WHERE provider_id = ?')
    .bind(input.providerId)
    .first<{ api_key: string | null; extra_json: string | null }>();

  const nextKey = input.clearKey
    ? null
    : input.apiKey && input.apiKey.trim().length > 0
      ? input.apiKey.trim()
      : existing?.api_key ?? null;

  const existingExtra = existing?.extra_json
    ? (JSON.parse(existing.extra_json) as Record<string, string>)
    : {};
  const mergedExtra = { ...existingExtra, ...(input.extra ?? {}) };
  const enabled = nextKey ? 1 : 0;

  await db
    .prepare(
      `INSERT INTO provider_configs (provider_id, enabled, api_key, endpoint_url, extra_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(provider_id) DO UPDATE SET
         enabled = excluded.enabled,
         api_key = excluded.api_key,
         endpoint_url = excluded.endpoint_url,
         extra_json = excluded.extra_json,
         updated_at = excluded.updated_at`,
    )
    .bind(
      input.providerId,
      enabled,
      nextKey,
      input.endpointUrl?.trim() || null,
      JSON.stringify(mergedExtra),
      now,
    )
    .run();

  return true;
}
