import { useEffect, useState, type SubmitEvent } from 'react';
import { Activity, Info, Loader2 } from 'lucide-react';
import type { TrafficApiResponse } from '../../pages/api/tools/traffic';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

export function TrafficCheckerView({ initialQuery }: { initialQuery: string }) {
  const [domain, setDomain] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrafficApiResponse | null>(null);

  const checkTraffic = async (target: string) => {
    const clean = target.trim();
    if (!clean) {
      setError('Enter a domain name (e.g. cloudflare.com).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/traffic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: clean }),
      });
      const data = (await res.json()) as TrafficApiResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Traffic lookup failed (HTTP ${res.status})`);
        return;
      }
      setResult(data);
    } catch {
      setError('Network error while checking traffic intelligence.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void checkTraffic(initialQuery);
    }
  }, [initialQuery]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void checkTraffic(domain);
  };

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Activity className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="Enter domain (e.g. toolscluster.in, astro.build)"
              aria-label="Domain for traffic check"
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-3.5 pl-10 text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{loading ? 'Checking...' : 'Check Traffic'}</span>
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}
      </section>

      {result && (
        <div className="space-y-6">
          <div className="workspace-surface flex flex-col gap-3 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-mono text-base font-bold text-[var(--text-primary)]">
                  {result.domain}
                </h2>
                <ProvenanceBadge
                  origin={result.dataAvailable ? 'estimated' : 'unavailable'}
                  confidence={result.dataAvailable ? 'medium' : 'insufficient'}
                  source={result.dataSource}
                />
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Source: {result.dataSource} · Checked: {result.lastUpdated.slice(0, 19).replace('T', ' ')} UTC
              </p>
            </div>
            <ExportActions
              filePrefix={`traffic-${result.domain}`}
              jsonPayload={result}
            />
          </div>

          {!result.dataAvailable ? (
            <section className="workspace-surface rounded-2xl p-5">
              <div className="rounded-xl badge-warning p-4 text-xs leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">{result.statusMessage}</p>
                    <p className="mt-1">
                      Public DNS and HTML signals cannot determine real visitor counts. To view real
                      traffic intelligence, add a Traffic API credential in{' '}
                      <a href="/settings" className="underline font-semibold">
                        API Settings
                      </a>{' '}
                      or connect Google Search Console for websites you own.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Alternative Public Infrastructure Signals (NOT Actual Traffic)
                  </h3>
                  <ProvenanceBadge origin="public_observable" confidence="high" />
                </div>
                <p className="mb-4 text-xs text-[var(--text-muted)]">
                  {result.publicSignalsAlternative.disclaimer}
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                    <span className="text-[var(--text-muted)]">Domain Age</span>
                    <p className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {result.publicSignalsAlternative.domainAge ?? 'Unavailable'}
                    </p>
                  </div>
                  <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                    <span className="text-[var(--text-muted)]">Sitemap Indexed URLs</span>
                    <p className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {result.publicSignalsAlternative.sitemapUrlCount} URLs
                    </p>
                  </div>
                  <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                    <span className="text-[var(--text-muted)]">CDN / Server Stack</span>
                    <p className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {result.publicSignalsAlternative.cdnOrServer.join(', ') || 'Undisclosed'}
                    </p>
                  </div>
                  <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                    <span className="text-[var(--text-muted)]">Homepage Response</span>
                    <p className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)]">
                      HTTP {result.publicSignalsAlternative.httpStatus} ·{' '}
                      {result.publicSignalsAlternative.responseTimeMs}ms
                    </p>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            result.metrics && (
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="workspace-surface rounded-xl p-4">
                  <span className="text-xs text-[var(--text-muted)]">Est. Monthly Organic Traffic</span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[var(--text-primary)]">
                    {result.metrics.estimatedMonthlyOrganicTraffic?.toLocaleString() ?? '—'}
                  </p>
                </div>
                <div className="workspace-surface rounded-xl p-4">
                  <span className="text-xs text-[var(--text-muted)]">Est. Total Visits</span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[var(--text-primary)]">
                    {result.metrics.estimatedTotalVisits?.toLocaleString() ?? '—'}
                  </p>
                </div>
                <div className="workspace-surface rounded-xl p-4">
                  <span className="text-xs text-[var(--text-muted)]">Organic Keywords</span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[var(--text-primary)]">
                    {result.metrics.organicKeywordsCount?.toLocaleString() ?? '—'}
                  </p>
                </div>
                <div className="workspace-surface rounded-xl p-4">
                  <span className="text-xs text-[var(--text-muted)]">Paid Keywords</span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[var(--text-primary)]">
                    {result.metrics.paidKeywordsCount?.toLocaleString() ?? '—'}
                  </p>
                </div>
              </section>
            )
          )}
        </div>
      )}
    </div>
  );
}
