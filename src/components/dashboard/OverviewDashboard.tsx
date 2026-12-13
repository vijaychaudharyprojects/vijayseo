import { useEffect, useState, type SubmitEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  FolderKanban,
  Globe,
  History,
  KeyRound,
  Layers,
  Loader2,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { NAV_TOOLS } from '../../lib/config/navigation';
import type { DashboardSummary } from '../../lib/types/seo';
import { NavIcon } from '../layout/NavIcons';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

type QuickMode = 'domain' | 'keywords' | 'domain-age' | 'tech-stack' | 'audit' | 'bulk';

const QUICK_MODES: {
  id: QuickMode;
  label: string;
  href: string;
  validationMode: 'domain' | 'keyword' | 'none';
  placeholder: string;
}[] = [
  {
    id: 'domain',
    label: 'Domain Analysis',
    href: '/domain',
    validationMode: 'domain',
    placeholder: 'e.g. toolscluster.in or https://cloudflare.com',
  },
  {
    id: 'keywords',
    label: 'Keyword Research',
    href: '/keywords',
    validationMode: 'keyword',
    placeholder: 'e.g. cloud accounting software india',
  },
  {
    id: 'domain-age',
    label: 'Website Age',
    href: '/domain-age',
    validationMode: 'domain',
    placeholder: 'e.g. toolscluster.in',
  },
  {
    id: 'tech-stack',
    label: 'Technology Checker',
    href: '/tech-stack',
    validationMode: 'domain',
    placeholder: 'e.g. https://astro.build',
  },
  {
    id: 'audit',
    label: 'SEO Audit',
    href: '/audit',
    validationMode: 'domain',
    placeholder: 'e.g. https://toolscluster.in',
  },
  {
    id: 'bulk',
    label: 'Bulk Checker',
    href: '/bulk',
    validationMode: 'none',
    placeholder: 'Launch batch URL / domain / keyword workspace',
  },
];

export function OverviewDashboard({
  initialSummary,
}: {
  initialSummary: DashboardSummary;
}) {
  const [summary, setSummary] = useState<DashboardSummary>(initialSummary);
  const [selectedMode, setSelectedMode] = useState<QuickMode>('domain');
  const [queryInput, setQueryInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [refreshingHealth, setRefreshingHealth] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const activeQuickMode =
    QUICK_MODES.find((m) => m.id === selectedMode) ?? QUICK_MODES[0];

  const refreshSummary = async () => {
    setRefreshingHealth(true);
    setHealthError(null);
    try {
      const response = await fetch('/api/dashboard/summary', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as DashboardSummary;
      setSummary(data);
    } catch (err) {
      setHealthError(
        err instanceof Error ? err.message : 'Could not refresh runtime status',
      );
    } finally {
      setRefreshingHealth(false);
    }
  };

  useEffect(() => {
    void refreshSummary();
    try {
      const stored = localStorage.getItem('vijayseo:preferences');
      if (stored) {
        const parsed = JSON.parse(stored) as {
          countryCode?: string;
          countryName?: string;
          currency?: string;
          searchEngine?: string;
        };
        if (parsed.countryCode && parsed.currency) {
          setSummary((prev) => ({
            ...prev,
            defaults: {
              ...prev.defaults,
              countryCode: parsed.countryCode ?? prev.defaults.countryCode,
              countryName: parsed.countryName ?? prev.defaults.countryName,
              currency: parsed.currency ?? prev.defaults.currency,
              searchEngine: parsed.searchEngine ?? prev.defaults.searchEngine,
            },
          }));
        }
      }
    } catch {
      // Ignore storage errors
    }

    const onPrefChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        countryCode?: string;
        countryName?: string;
        currency?: string;
        searchEngine?: string;
      }>).detail;
      if (!detail?.countryCode) return;
      setSummary((prev) => ({
        ...prev,
        defaults: {
          ...prev.defaults,
          countryCode: detail.countryCode ?? prev.defaults.countryCode,
          countryName: detail.countryName ?? prev.defaults.countryName,
          currency: detail.currency ?? prev.defaults.currency,
          searchEngine: detail.searchEngine ?? prev.defaults.searchEngine,
        },
      }));
    };
    window.addEventListener('vijayseo:preferences', onPrefChange);
    return () => window.removeEventListener('vijayseo:preferences', onPrefChange);
  }, []);

  const handleQuickLaunch = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);

    if (activeQuickMode.validationMode === 'none') {
      window.location.href = activeQuickMode.href;
      return;
    }

    const trimmed = queryInput.trim();
    if (!trimmed) {
      setValidationError(
        activeQuickMode.validationMode === 'domain'
          ? 'Enter a domain or public HTTP/HTTPS URL.'
          : 'Enter a seed keyword to inspect.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/validate-target', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: activeQuickMode.validationMode,
          query: trimmed,
        }),
      });
      const payload = (await response.json()) as {
        valid: boolean;
        error?: string;
        normalized?: { hostname?: string; url?: string; keyword?: string };
      };

      if (!response.ok || !payload.valid) {
        setValidationError(payload.error ?? 'Input failed validation.');
        setSubmitting(false);
        return;
      }

      const targetParam =
        activeQuickMode.validationMode === 'domain'
          ? payload.normalized?.url ?? trimmed
          : payload.normalized?.keyword ?? trimmed;

      const countryParam =
        activeQuickMode.validationMode === 'keyword'
          ? `&country=${encodeURIComponent(summary.defaults.countryCode)}`
          : '';
      window.location.href = `${activeQuickMode.href}?q=${encodeURIComponent(targetParam)}${countryParam}`;
    } catch {
      setValidationError('Unable to reach validation endpoint.');
      setSubmitting(false);
    }
  };

  const quickActionTools = NAV_TOOLS.filter(
    (t) => t.id !== 'overview' && t.id !== 'settings',
  );

  const statCards = [
    {
      label: 'Domains Analyzed',
      value: summary.stats.domainsAnalyzed,
      helper: 'Persisted in Cloudflare D1',
      icon: Globe,
    },
    {
      label: 'Keywords Researched',
      value: summary.stats.keywordsResearched,
      helper: 'Indexed in D1 keyword store',
      icon: Search,
    },
    {
      label: 'Saved Keywords',
      value: summary.stats.savedKeywords,
      helper: 'Bookmarked across projects',
      icon: Layers,
    },
    {
      label: 'Completed Audits',
      value: summary.stats.completedAudits,
      helper: 'Technical & CWV snapshots',
      icon: ShieldCheck,
    },
    {
      label: 'Saved Projects',
      value: summary.stats.savedProjects,
      helper: 'Active research workspaces',
      icon: FolderKanban,
    },
  ];

  const freeProvidersCount = summary.providers.filter(
    (p) => p.tier !== 'optional_paid',
  ).length;
  const configuredProvidersCount = summary.providers.filter(
    (p) => p.configured,
  ).length;

  return (
    <div className="space-y-6">
      {/* Live Workspace Readiness Banner */}
      <section className="workspace-surface rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold badge-success">
                All 17 SEO Modules Live
              </span>
              <ProvenanceBadge
                origin="public_observable"
                confidence="high"
                source="Cloudflare Workers + D1 + KV"
              />
            </div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Personal SEO Intelligence Workspace — Zero Fabricated Metrics
            </h2>
            <p className="max-w-3xl text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
              Run real RDAP domain age checks, DNS lookups, HTTP/redirect audits, technology
              fingerprinting, Google/Bing keyword expansion, SERP URL analysis, competitor
              comparisons, and PageSpeed Insights directly from one workspace. Optional API keys can
              be added anytime in <a href="/settings" className="font-semibold text-accent underline">API Settings</a>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshSummary()}
            disabled={refreshingHealth}
            className="btn-secondary inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3 text-xs"
          >
            {refreshingHealth ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Server className="h-3.5 w-3.5 text-success" />
            )}
            <span>Refresh Live Status</span>
          </button>
        </div>
        {healthError && (
          <div className="mt-3 flex items-center gap-2 rounded-lg badge-danger px-3 py-2 text-xs font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Runtime check warning: {healthError}</span>
          </div>
        )}
      </section>

      {/* Section A: Quick SEO Research */}
      <section className="workspace-surface rounded-2xl p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Quick SEO Research
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Pick a tool below, enter a domain, URL, or seed keyword, and launch live analysis
              immediately.
            </p>
          </div>
          <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
            Default: {summary.defaults.countryCode} · {summary.defaults.currency}
          </span>
        </div>

        <div className="mb-4 flex flex-wrap gap-1.5">
          {QUICK_MODES.map((mode) => {
            const active = mode.id === selectedMode;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setSelectedMode(mode.id);
                  setValidationError(null);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'badge-accent'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleQuickLaunch} className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <input
              type="text"
              value={queryInput}
              onChange={(e) => {
                setQueryInput(e.target.value);
                if (validationError) setValidationError(null);
              }}
              disabled={activeQuickMode.validationMode === 'none'}
              placeholder={activeQuickMode.placeholder}
              aria-label={activeQuickMode.label}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 text-sm text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-65"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>Run {activeQuickMode.label}</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {validationError && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg badge-danger px-3 py-2 text-xs font-medium"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}
      </section>

      {/* Section D: Research Statistics */}
      <section aria-labelledby="stats-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2
            id="stats-heading"
            className="text-sm font-semibold uppercase tracking-wider text-[var(--text-muted)]"
          >
            Research Statistics (Live D1 Counts)
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Updated directly from Cloudflare D1
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="workspace-surface rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    {card.label}
                  </span>
                  <Icon className="h-4 w-4 text-accent" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                  {card.value}
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {card.helper}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Sections B & C + Runtime Telemetry */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Research */}
        <section className="workspace-surface rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Recent Research
              </h2>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {summary.recentActivity.length} items
            </span>
          </div>

          {summary.recentActivity.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-center">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                No recent analyses recorded yet
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                Run any domain, keyword, or site audit above to record live research history here.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {summary.recentActivity.map((item) => (
                <li key={item.id}>
                  <a
                    href={item.toolHref}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs hover:border-[var(--border-strong)]"
                  >
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {item.target}
                    </span>
                    <span className="ml-2 shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] badge-accent">
                      {item.type}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Saved Projects */}
        <section className="workspace-surface rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-info" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Saved Projects
              </h2>
            </div>
            <a
              href="/projects"
              className="text-xs font-semibold text-accent hover:underline"
            >
              Manage →
            </a>
          </div>

          {summary.savedProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-center">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                No projects saved yet
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                Create a project in Saved Projects or click &ldquo;Save to Projects&rdquo; inside
                Domain Analyzer.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {summary.savedProjects.map((proj) => (
                <li key={proj.id}>
                  <a
                    href={`/domain?q=${encodeURIComponent(proj.domain)}`}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs hover:border-[var(--border-strong)]"
                  >
                    <div className="min-w-0">
                      <span className="block truncate font-semibold text-[var(--text-primary)]">
                        {proj.name}
                      </span>
                      <span className="block truncate font-mono text-[11px] text-[var(--text-muted)]">
                        {proj.domain}
                      </span>
                    </div>
                    <span className="ml-2 shrink-0 font-mono text-[11px] text-accent">
                      {proj.lastAuditScore !== null ? `${proj.lastAuditScore}/100` : 'Inspect →'}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Cloudflare Bindings & Provider Readiness */}
        <section className="workspace-surface rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-success" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Cloudflare &amp; Provider Status
              </h2>
            </div>
            <a
              href="/settings"
              className="text-xs font-semibold text-accent hover:underline"
            >
              Settings →
            </a>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg workspace-elevated px-3 py-2">
              <span className="text-[var(--text-secondary)]">Worker SSR Runtime</span>
              <span className="inline-flex items-center gap-1 font-semibold text-success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg workspace-elevated px-3 py-2">
              <span className="text-[var(--text-secondary)]">D1 Database (`DB`)</span>
              <span
                className={`font-semibold ${
                  summary.bindings.d1Configured ? 'text-success' : 'text-warning'
                }`}
              >
                {summary.bindings.d1Configured ? 'Bound & Active' : 'Unavailable'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg workspace-elevated px-3 py-2">
              <span className="text-[var(--text-secondary)]">KV Cache (`CACHE`)</span>
              <span
                className={`font-semibold ${
                  summary.bindings.kvConfigured ? 'text-success' : 'text-warning'
                }`}
              >
                {summary.bindings.kvConfigured ? 'Bound & Active' : 'Unavailable'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg workspace-elevated px-3 py-2">
              <span className="text-[var(--text-secondary)]">Data Providers Ready</span>
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {configuredProvidersCount}/{summary.providers.length} ({freeProvidersCount} free)
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Section E: Quick Actions (All Major SEO Tools) */}
      <section aria-labelledby="quick-actions-heading">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2
            id="quick-actions-heading"
            className="text-sm font-semibold uppercase tracking-wider text-[var(--text-muted)]"
          >
            All SEO Research Tools
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            {quickActionTools.length} live specialized modules
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {quickActionTools.map((tool) => (
            <a
              key={tool.id}
              href={tool.href}
              className="workspace-surface group flex flex-col justify-between rounded-xl p-4 transition-colors hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-accent">
                      <NavIcon name={tool.icon} className="h-4 w-4" />
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {tool.title}
                    </h3>
                  </div>
                  <span className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold badge-success">
                    Live
                  </span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {tool.description}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  {tool.requiresApiKey ? (
                    <>
                      <KeyRound className="h-3 w-3 text-warning" />
                      <span>Optional API / CSV</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3 w-3 text-success" />
                      <span>Free Public Signals</span>
                    </>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent transition-transform group-hover:translate-x-0.5">
                  Launch <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
