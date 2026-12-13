import { useEffect, useState } from 'react';
import { FileSpreadsheet, Globe, Printer, ShieldCheck } from 'lucide-react';
import { ExportActions } from '../ui/ExportActions';

interface ReportsData {
  domains: Array<{
    id: string;
    domain: string;
    snapshot_json: string;
    source: string;
    confidence: string;
    created_at: string;
  }>;
  audits: Array<{
    id: string;
    target_url: string;
    domain: string;
    health_score: number;
    critical_count: number;
    warning_count: number;
    passed_count: number;
    pages_crawled: number;
    summary_json: string;
    created_at: string;
  }>;
  savedKeywords: Array<Record<string, unknown>>;
  comparisons: Array<{
    id: string;
    primary_domain: string;
    competitor_domain: string;
    created_at: string;
  }>;
}

export function ReportsView() {
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/reports')
      .then((r) => r.json())
      .then((json) => setData(json as ReportsData))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="workspace-surface rounded-2xl p-8 text-center text-xs text-[var(--text-muted)]">
        Loading saved research reports from Cloudflare D1...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="workspace-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Saved Reports, Snapshots &amp; Printable PDF View
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Reopen historical domain and audit snapshots stored in D1 without re-running external
            API requests, export CSV/JSON, or print directly to PDF.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="btn-primary no-print inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs"
        >
          <Printer className="h-4 w-4" />
          Print / Save as PDF
        </button>
      </div>

      {/* Saved Domain Snapshots */}
      <section className="workspace-surface rounded-2xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-accent" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Domain Analysis Snapshots ({data?.domains.length ?? 0})
            </h3>
          </div>
          {data && data.domains.length > 0 && (
            <ExportActions
              filePrefix="vijayseo-domain-snapshots"
              jsonPayload={data.domains}
              csvHeaders={['Domain', 'Source', 'Confidence', 'Analyzed At']}
              csvRows={data.domains.map((d) => [d.domain, d.source, d.confidence, d.created_at])}
              showPrint={false}
            />
          )}
        </div>

        {!data?.domains.length ? (
          <p className="text-xs text-[var(--text-muted)]">
            No domain snapshots recorded yet. Run Domain Analyzer to store snapshots.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Domain</th>
                  <th className="py-2 pr-3 font-semibold">Source</th>
                  <th className="py-2 pr-3 font-semibold">Analyzed At</th>
                  <th className="py-2 text-right font-semibold">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.domains.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--text-primary)]">
                      {d.domain}
                    </td>
                    <td className="py-2.5 pr-3 text-[var(--text-secondary)]">{d.source}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-muted)]">
                      {d.created_at.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 text-right">
                      <a href={`/domain?q=${encodeURIComponent(d.domain)}`} className="font-semibold text-accent hover:underline">
                        Reopen →
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Saved Technical SEO Audits */}
      <section className="workspace-surface rounded-2xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-success" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Site Audit History ({data?.audits.length ?? 0})
            </h3>
          </div>
          {data && data.audits.length > 0 && (
            <ExportActions
              filePrefix="vijayseo-audit-history"
              jsonPayload={data.audits}
              csvHeaders={['Domain', 'URL', 'Health Score', 'Critical', 'Warnings', 'Passed', 'Pages Crawled', 'Date']}
              csvRows={data.audits.map((a) => [
                a.domain,
                a.target_url,
                a.health_score,
                a.critical_count,
                a.warning_count,
                a.passed_count,
                a.pages_crawled,
                a.created_at,
              ])}
              showPrint={false}
            />
          )}
        </div>

        {!data?.audits.length ? (
          <p className="text-xs text-[var(--text-muted)]">
            No site audits completed yet. Run SEO Site Audit to save reports.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Domain</th>
                  <th className="py-2 pr-3 font-semibold">Health Score</th>
                  <th className="py-2 pr-3 font-semibold">Critical / Warn / Pass</th>
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 text-right font-semibold">Rerun</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.audits.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--text-primary)]">
                      {a.domain}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold text-accent">
                      {a.health_score}/100
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[var(--text-secondary)]">
                      {a.critical_count} / {a.warning_count} / {a.passed_count}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-muted)]">
                      {a.created_at.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 text-right">
                      <a href={`/audit?q=${encodeURIComponent(a.target_url)}`} className="font-semibold text-accent hover:underline">
                        Open →
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Competitor Comparisons */}
      <section className="workspace-surface rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Competitor Comparisons ({data?.comparisons.length ?? 0})
          </h3>
        </div>
        {!data?.comparisons.length ? (
          <p className="text-xs text-[var(--text-muted)]">
            No competitor comparisons saved yet.
          </p>
        ) : (
          <ul className="space-y-2 text-xs">
            {data.comparisons.map((c) => (
              <li key={c.id} className="workspace-elevated flex items-center justify-between rounded-xl px-3.5 py-2.5">
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {c.primary_domain} vs {c.competitor_domain}
                </span>
                <a
                  href={`/competitors?my=${encodeURIComponent(c.primary_domain)}&comp=${encodeURIComponent(c.competitor_domain)}`}
                  className="font-semibold text-accent hover:underline"
                >
                  Open Comparison →
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
