import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { ensureD1Schema } from '../../../lib/db/d1';
import {
  getAllMaskedProviderConfigs,
  saveProviderConfig,
} from '../../../lib/providers/config-store';
import {
  getAuthConfigState,
  setD1WorkspacePin,
} from '../../../lib/security/auth';

export const prerender = false;

const UpdateSettingsSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save_workspace'),
    theme: z.enum(['dark', 'light']),
    defaultCountry: z.string().min(2).max(4),
    defaultCurrency: z.string().min(3).max(5),
    searchEngine: z.string().min(3).max(60),
    cacheTtlSeconds: z.number().int().min(60).max(86400 * 7),
    defaultExportFormat: z.enum(['csv', 'json']),
  }),
  z.object({
    action: z.literal('save_provider'),
    providerId: z.enum([
      'pagespeed',
      'search-console',
      'google-ads',
      'serp-api',
      'traffic-api',
      'backlink-api',
    ]),
    apiKey: z.string().max(1000).optional(),
    clearKey: z.boolean().optional(),
    endpointUrl: z.string().max(500).optional(),
    extra: z.record(z.string(), z.string()).optional(),
  }),
  z.object({
    action: z.literal('set_pin'),
    pin: z.string().max(200).nullable(),
  }),
]);

export const GET: APIRoute = async () => {
  const db = env.DB;
  await ensureD1Schema(db);
  const providers = await getAllMaskedProviderConfigs(db);
  const auth = await getAuthConfigState(
    env as unknown as Record<string, unknown>,
    db,
  );

  let workspace = {
    theme: 'dark',
    defaultCountry: 'IN',
    defaultCurrency: 'INR',
    searchEngine: 'google.co.in',
    cacheTtlSeconds: 3600,
    defaultExportFormat: 'csv',
  };

  if (db) {
    try {
      const row = await db
        .prepare('SELECT theme, default_country, default_currency, search_engine, cache_ttl_seconds, default_export_format FROM workspace_settings WHERE id = ?')
        .bind('default')
        .first<{
          theme: string;
          default_country: string;
          default_currency: string;
          search_engine: string;
          cache_ttl_seconds: number;
          default_export_format: string;
        }>();
      if (row) {
        workspace = {
          theme: row.theme,
          defaultCountry: row.default_country,
          defaultCurrency: row.default_currency,
          searchEngine: row.search_engine,
          cacheTtlSeconds: row.cache_ttl_seconds,
          defaultExportFormat: row.default_export_format,
        };
      }
    } catch {
      // Use defaults
    }
  }

  return Response.json({
    workspace,
    providers,
    auth: { enabled: auth.enabled, source: auth.source },
  });
};

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid settings payload' },
      { status: 400 },
    );
  }

  const db = env.DB;
  if (!(await ensureD1Schema(db)) || !db) {
    return Response.json(
      { error: 'Cloudflare D1 binding (DB) is unavailable.' },
      { status: 503 },
    );
  }

  const data = parsed.data;
  if (data.action === 'save_workspace') {
    await db
      .prepare(
        `INSERT INTO workspace_settings (id, theme, default_country, default_currency, search_engine, cache_ttl_seconds, default_export_format, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           theme = excluded.theme,
           default_country = excluded.default_country,
           default_currency = excluded.default_currency,
           search_engine = excluded.search_engine,
           cache_ttl_seconds = excluded.cache_ttl_seconds,
           default_export_format = excluded.default_export_format,
           updated_at = excluded.updated_at`,
      )
      .bind(
        'default',
        data.theme,
        data.defaultCountry,
        data.defaultCurrency,
        data.searchEngine,
        data.cacheTtlSeconds,
        data.defaultExportFormat,
        new Date().toISOString(),
      )
      .run();

    return Response.json({ ok: true });
  }

  if (data.action === 'save_provider') {
    await saveProviderConfig(db, {
      providerId: data.providerId,
      apiKey: data.apiKey,
      clearKey: data.clearKey,
      endpointUrl: data.endpointUrl,
      extra: data.extra,
    });
    const providers = await getAllMaskedProviderConfigs(db);
    return Response.json({ ok: true, providers });
  }

  if (data.action === 'set_pin') {
    const clean = data.pin?.trim() || null;
    if (clean && clean.length < 4) {
      return Response.json(
        { error: 'Passphrase must be at least 4 characters long (or clear to disable).' },
        { status: 400 },
      );
    }
    await setD1WorkspacePin(db, clean);
    return Response.json({ ok: true, authEnabled: Boolean(clean) });
  }

  return Response.json({ error: 'Unsupported action' }, { status: 400 });
};
