import { env } from 'cloudflare:workers';
import { DEFAULT_WORKSPACE_PREFERENCES, PROVIDER_CATALOG } from '../config/defaults';
import { ensureD1Schema } from '../db/d1';
import { getAuthConfigState } from '../security/auth';
import type {
  BindingHealth,
  DashboardSummary,
  ProviderDescriptor,
  RecentResearchItem,
  SavedProjectSummary,
} from '../types/seo';
import { getAllMaskedProviderConfigs } from './config-store';

function readEnvString(key: string): string | undefined {
  const record = env as unknown as Record<string, unknown>;
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function hasEnvBinding(key: string): boolean {
  const record = env as unknown as Record<string, unknown>;
  return record[key] !== undefined && record[key] !== null;
}

export async function getBindingHealthAsync(): Promise<BindingHealth> {
  const authState = await getAuthConfigState(
    env as unknown as Record<string, unknown>,
    env.DB,
  );
  return {
    workerRuntime: true,
    d1Configured: hasEnvBinding('DB'),
    kvConfigured: hasEnvBinding('CACHE'),
    queuesConfigured: hasEnvBinding('JOBS'),
    authProtected: authState.enabled,
  };
}

export function getBindingHealth(): BindingHealth {
  return {
    workerRuntime: true,
    d1Configured: hasEnvBinding('DB'),
    kvConfigured: hasEnvBinding('CACHE'),
    queuesConfigured: hasEnvBinding('JOBS'),
    authProtected: Boolean(readEnvString('APP_ACCESS_PIN')),
  };
}

export async function getProviderStatusesAsync(): Promise<ProviderDescriptor[]> {
  const stored = await getAllMaskedProviderConfigs(env.DB);
  const storedMap = new Map(stored.map((s) => [s.providerId, s]));

  return PROVIDER_CATALOG.map((provider) => {
    const dbCfg = storedMap.get(provider.id);
    let configured = false;
    if (
      provider.id === 'rdap' ||
      provider.id === 'doh-dns' ||
      provider.id === 'http-inspector' ||
      provider.id === 'pagespeed'
    ) {
      configured = true;
    } else if (dbCfg) {
      configured = dbCfg.hasKey && dbCfg.enabled;
    }

    const hasCustomPageSpeedKey = storedMap.get('pagespeed')?.hasKey ?? false;
    return {
      ...provider,
      configured,
      description:
        provider.id === 'pagespeed' && !hasCustomPageSpeedKey
          ? `${provider.description} (Works keyless with IP limits; add PAGESPEED_API_KEY in Settings or Secrets for higher quota.)`
          : provider.description,
    };
  });
}

export function getProviderStatuses(): ProviderDescriptor[] {
  return PROVIDER_CATALOG.map((provider) => ({
    ...provider,
    configured:
      provider.id === 'rdap' ||
      provider.id === 'doh-dns' ||
      provider.id === 'http-inspector' ||
      provider.id === 'pagespeed',
  }));
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const bindings = await getBindingHealthAsync();
  const providers = await getProviderStatusesAsync();

  let stats = {
    domainsAnalyzed: 0,
    keywordsResearched: 0,
    savedKeywords: 0,
    completedAudits: 0,
    savedProjects: 0,
  };
  let recentActivity: RecentResearchItem[] = [];
  let savedProjects: SavedProjectSummary[] = [];

  if (env.DB && (await ensureD1Schema(env.DB))) {
    try {
      const [domCount, kwCount, savedKwCount, auditCount, projCount, recentRows, projectRows] =
        await Promise.all([
          env.DB.prepare('SELECT COUNT(*) as c FROM domains').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM keywords').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM saved_keywords').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM seo_audits').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM projects').first<{ c: number }>(),
          env.DB.prepare(
            'SELECT id, tool_type, target, tool_href, data_origin, confidence, source, created_at FROM research_history ORDER BY created_at DESC LIMIT 8',
          ).all<{
            id: string;
            tool_type: RecentResearchItem['type'];
            target: string;
            tool_href: string;
            data_origin: RecentResearchItem['provenance']['origin'];
            confidence: RecentResearchItem['provenance']['confidence'];
            source: string;
            created_at: string;
          }>(),
          env.DB.prepare(
            `SELECT p.id, p.name, p.domain, p.updated_at,
                    (SELECT COUNT(*) FROM saved_keywords sk WHERE sk.project_id = p.id) as kw_count,
                    (SELECT sa.health_score FROM seo_audits sa WHERE sa.project_id = p.id OR sa.domain = p.domain ORDER BY sa.created_at DESC LIMIT 1) as last_audit
             FROM projects p ORDER BY p.updated_at DESC LIMIT 5`,
          ).all<{
            id: string;
            name: string;
            domain: string;
            updated_at: string;
            kw_count: number;
            last_audit: number | null;
          }>(),
        ]);

      stats = {
        domainsAnalyzed: domCount?.c ?? 0,
        keywordsResearched: kwCount?.c ?? 0,
        savedKeywords: savedKwCount?.c ?? 0,
        completedAudits: auditCount?.c ?? 0,
        savedProjects: projCount?.c ?? 0,
      };

      recentActivity = recentRows.results.map((r) => ({
        id: r.id,
        type: r.tool_type,
        target: r.target,
        toolHref: r.tool_href,
        analyzedAt: r.created_at,
        provenance: {
          origin: r.data_origin,
          confidence: r.confidence,
          source: r.source,
          fetchedAt: r.created_at,
        },
      }));

      savedProjects = projectRows.results.map((p) => ({
        id: p.id,
        name: p.name,
        domain: p.domain,
        keywordsCount: p.kw_count ?? 0,
        lastAuditScore: p.last_audit ?? null,
        updatedAt: p.updated_at,
      }));
    } catch {
      // Keep default empty counts if DB read fails
    }
  }

  return {
    stats,
    recentActivity,
    savedProjects,
    bindings,
    providers,
    defaults: {
      countryCode: readEnvString('DEFAULT_COUNTRY') ?? DEFAULT_WORKSPACE_PREFERENCES.countryCode,
      countryName: DEFAULT_WORKSPACE_PREFERENCES.countryName,
      currency: readEnvString('DEFAULT_CURRENCY') ?? DEFAULT_WORKSPACE_PREFERENCES.currency,
      searchEngine:
        readEnvString('DEFAULT_SEARCH_ENGINE') ?? DEFAULT_WORKSPACE_PREFERENCES.searchEngine,
      theme: DEFAULT_WORKSPACE_PREFERENCES.theme,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function logStructured(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {},
): void {
  const payload = JSON.stringify({
    ts: new Date().toISOString(),
    service: 'vijayseo',
    level,
    event,
    ...meta,
  });
  if (level === 'error') {
    console.error(payload);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.log(payload);
  }
}
