import { useEffect, useState, type SubmitEvent } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Info,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import type { SiteAuditReport } from '../../lib/seo/site-audit';
import { ScoreGauge } from '../charts/Charts';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

export function SiteAuditView({ initialQuery }: { initialQuery: string }) {
  const [url, setUrl] = useState(initialQuery);
  const [maxPages, setMaxPages] = useState(5);
  const [includePageSpeed, setIncludePageSpeed] = useState(true);
  const [strategy, setStrategy] = useState<'mobile' | 'desktop'>('mobile');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'passed'>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SiteAuditReport | null>(null);

  const runAudit = async (targetUrl: string) => {
    const clean = targetUrl.trim();
    if (!clean) {
      setError('Enter a website URL to audit (e.g. https://toolscluster.in).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: clean,
          maxPages,
          includePageSpeed,
          strategy,
        }),
      });
      const data = (await res.json()) as SiteAuditReport & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Site audit failed (HTTP ${res.status})`);
        return;
      }
      setReport(data);
    } catch {
      setError('Network error while running SEO site audit.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void runAudit(initialQuery);
    }
  }, [initialQuery]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runAudit(url);
  };

  const visibleIssues = (report?.issues ?? []).filter(
    (issue) => severityFilter === 'all' || issue.severity === severityFilter,
  );

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="relative lg:col-span-6">
              <ShieldCheck className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                aria-label="Website URL for SEO audit"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-3.5 pl-10 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                aria-label="Max crawl pages"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
              >
                <option value={1}>1 page (Fast)</option>
                <option value={3}>Up to 3 pages</option>
                <option value={5}>Up to 5 pages</option>
                <option value={8}>Up to 8 pages</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as 'mobile' | 'desktop')}
                aria-label="PageSpeed strategy"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
              >
                <option value="mobile">Mobile CWV</option>
                <option value="desktop">Desktop CWV</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? 'Auditing...' : 'Run SEO Audit'}</span>
              </button>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={includePageSpeed}
              onChange={(e) => setIncludePageSpeed(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>Include Google PageSpeed Insights v5 Core Web Vitals check (adds ~5–12s)</span>
          </label>
        </form>

        {error && (
          <div className="mt-4 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}
      </section>

      {loading && (
        <section className="workspace-surface rounded-2xl p-8 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-accent" />
          <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
            Crawling pages politely (respecting robots.txt) &amp; measuring Core Web Vitals...
          </p>
        </section>
      )}

      {report && !loading && (
        <div className="space-y-6">
          {/* Score Overview + Gauges */}
          <section className="workspace-surface rounded-2xl p-5 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-mono text-base font-bold text-[var(--text-primary)]">
                    {report.domain}
                  </h2>
                  <ProvenanceBadge
                    origin="public_observable"
                    confidence="high"
                    source="Edge Technical Crawler + PageSpeed v5"
                  />
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Crawled {report.summaryCounts.pagesCrawled} page(s) · robots.txt{' '}
                  {report.robotsTxtFound ? 'found' : 'missing'} · sitemap{' '}
                  {report.sitemapFound ? `${report.sitemapUrlCount} URLs` : 'missing'}
                </p>
              </div>
              <ExportActions
                filePrefix={`seo-audit-${report.domain}`}
                jsonPayload={report}
                csvHeaders={['Severity', 'Category', 'Title', 'Description', 'Recommendation', 'URL']}
                csvRows={report.issues.map((i) => [
                  i.severity,
                  i.category,
                  i.title,
                  i.description,
                  i.recommendation,
                  i.affectedUrl ?? report.targetUrl,
                ])}
              />
            </div>

            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              <ScoreGauge score={report.healthScore} label="Overall SEO Health" />
              <ScoreGauge score={report.scoreBreakdown.technicalScore} label="Technical SEO (40%)" />
              <ScoreGauge score={report.scoreBreakdown.onPageScore} label="On-Page SEO (40%)" />
              <ScoreGauge score={report.scoreBreakdown.performanceScore} label="Performance (20%)" />
            </div>

            <p className="mt-5 rounded-xl badge-info px-3.5 py-2.5 text-xs">
              <strong>Scoring Formula:</strong> {report.scoreBreakdown.methodology}{' '}
              {report.disclaimer}
            </p>
          </section>

          {/* Google PageSpeed Insights / Core Web Vitals */}
          {report.pagespeed && (
            <section className="workspace-surface rounded-2xl p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-accent" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Google PageSpeed Insights &amp; Core Web Vitals ({report.pagespeed.strategy})
                  </h2>
                </div>
                <ProvenanceBadge
                  origin={report.pagespeed.provenance.origin}
                  confidence={report.pagespeed.provenance.confidence}
                  source={report.pagespeed.provenance.source}
                />
              </div>

              {!report.pagespeed.available ? (
                <div className="rounded-xl badge-warning p-3.5 text-xs">
                  {report.pagespeed.error ?? 'PageSpeed Insights metrics unavailable.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    ['Performance', report.pagespeed.scores.performance !== null ? `${report.pagespeed.scores.performance}/100` : '—'],
                    ['LCP', report.pagespeed.vitals.lcp ?? '—'],
                    ['CLS', report.pagespeed.vitals.cls ?? '—'],
                    ['TBT', report.pagespeed.vitals.tbt ?? '—'],
                    ['FCP / TTFB', `${report.pagespeed.vitals.fcp ?? '—'} / ${report.pagespeed.vitals.ttfb ?? '—'}`],
                  ].map(([k, v]) => (
                    <div key={k} className="workspace-elevated rounded-xl p-3 text-xs">
                      <span className="text-[var(--text-muted)]">{k}</span>
                      <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)]">
                        {v}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Issues & Fixes */}
          <section className="workspace-surface rounded-2xl p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Audit Findings &amp; Recommended Fixes
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['all', `All (${report.issues.length})`],
                  ['critical', `Critical (${report.summaryCounts.critical})`],
                  ['warning', `Warnings (${report.summaryCounts.warnings})`],
                  ['passed', `Passed (${report.summaryCounts.passed})`],
                ].map(([sev, label]) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev as typeof severityFilter)}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                      severityFilter === sev
                        ? 'badge-accent'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {visibleIssues.map((issue, idx) => (
                <div
                  key={`${issue.code}-${idx}`}
                  className="workspace-elevated rounded-xl p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {issue.severity === 'critical' ? (
                        <AlertOctagon className="h-4 w-4 text-danger" />
                      ) : issue.severity === 'warning' ? (
                        <AlertTriangle className="h-4 w-4 text-warning" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      )}
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {issue.title}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        issue.severity === 'critical'
                          ? 'badge-danger'
                          : issue.severity === 'warning'
                            ? 'badge-warning'
                            : 'badge-success'
                      }`}
                    >
                      {issue.category} · {issue.severity}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[var(--text-secondary)]">{issue.description}</p>
                  <p className="mt-1.5 text-[var(--text-primary)]">
                    <strong>Fix:</strong> {issue.recommendation}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Crawled Pages Table */}
          {report.crawledPages.length > 0 && (
            <section className="workspace-surface rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
                Crawled Pages Inventory ({report.crawledPages.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="py-2 pr-3 font-semibold">URL</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 pr-3 font-semibold">Title</th>
                      <th className="py-2 pr-3 font-semibold">H1</th>
                      <th className="py-2 pr-3 font-semibold">Words</th>
                      <th className="py-2 font-semibold">Noindex</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {report.crawledPages.map((p) => (
                      <tr key={p.url}>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-accent break-all">
                          {p.url}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">{p.status}</td>
                        <td className="py-2.5 pr-3 text-[var(--text-primary)]">
                          {p.title ?? 'Missing'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">{p.h1Count}</td>
                        <td className="py-2.5 pr-3 font-mono">{p.wordCount}</td>
                        <td className="py-2.5 font-mono">{p.noindex ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.orphanSitemapCandidates.length > 0 && (
                <div className="mt-4 flex items-start gap-2 rounded-xl badge-warning p-3 text-xs">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <strong>Potential Orphan Sitemap URLs (not linked from homepage):</strong>{' '}
                    {report.orphanSitemapCandidates.slice(0, 5).join(', ')}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
