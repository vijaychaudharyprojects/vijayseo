import { useEffect, useState, type ChangeEvent, type SubmitEvent } from 'react';
import { Info, Link2, Loader2, Upload } from 'lucide-react';
import type { BacklinksApiResponse } from '../../pages/api/tools/backlinks';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

export function BacklinkCheckerView({ initialQuery }: { initialQuery: string }) {
  const [domain, setDomain] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacklinksApiResponse | null>(null);

  const inspectBacklinks = async (
    targetDomain: string,
    importedRows?: {
      sourceUrl: string;
      targetUrl?: string;
      anchorText?: string;
      followType?: 'follow' | 'nofollow';
    }[],
  ) => {
    const clean = targetDomain.trim();
    if (!clean) {
      setError('Enter a domain name.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/backlinks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: clean, importedRows }),
      });
      const data = (await res.json()) as BacklinksApiResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Backlink check failed (HTTP ${res.status})`);
        return;
      }
      setResult(data);
    } catch {
      setError('Network error while inspecting backlinks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void inspectBacklinks(initialQuery);
    }
  }, [initialQuery]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void inspectBacklinks(domain);
  };

  const handleCsvUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!domain.trim()) {
      setError('Enter your target domain before importing a backlink CSV.');
      return;
    }
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      setError('Backlink CSV must have a header row and at least one link row.');
      return;
    }
    const headers = lines[0].split(',').map((h) => h.replace(/^["']|["']$/g, '').trim().toLowerCase());
    const srcIdx = headers.findIndex((h) => h.includes('source') || h.includes('referring') || h.includes('url'));
    const tgtIdx = headers.findIndex((h) => h.includes('target'));
    const ancIdx = headers.findIndex((h) => h.includes('anchor'));
    const relIdx = headers.findIndex((h) => h.includes('nofollow') || h.includes('follow') || h.includes('type'));

    const rows = lines.slice(1, 500).map((line) => {
      const cols = line.split(',').map((c) => c.replace(/^["']|["']$/g, '').trim());
      const relStr = relIdx >= 0 ? (cols[relIdx] ?? '').toLowerCase() : '';
      return {
        sourceUrl: cols[srcIdx >= 0 ? srcIdx : 0] ?? '',
        targetUrl: tgtIdx >= 0 ? cols[tgtIdx] : undefined,
        anchorText: ancIdx >= 0 ? cols[ancIdx] : undefined,
        followType: relStr.includes('nofollow') ? ('nofollow' as const) : ('follow' as const),
      };
    }).filter((r) => r.sourceUrl);

    void inspectBacklinks(domain, rows);
  };

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="Enter domain (e.g. toolscluster.in)"
              aria-label="Domain for backlink research"
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-3.5 pl-10 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{loading ? 'Checking...' : 'Check Backlinks'}</span>
            </button>
            <label className="btn-secondary inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs">
              <Upload className="h-4 w-4" />
              <span>Import Backlink CSV</span>
              <input
                type="file"
                accept=".csv,.txt"
                onChange={(e) => void handleCsvUpload(e)}
                className="sr-only"
              />
            </label>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}
      </section>

      {result && (
        <div className="space-y-6">
          <section className="workspace-surface rounded-2xl p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-mono text-base font-bold text-[var(--text-primary)]">
                  {result.domain}
                </h2>
                <ProvenanceBadge
                  origin={
                    result.mode === 'provider_api' || result.mode === 'imported_dataset'
                      ? 'actual_provider'
                      : 'unavailable'
                  }
                  confidence={result.mode === 'public_outbound_only' ? 'insufficient' : 'high'}
                />
              </div>
              <ExportActions
                filePrefix={`backlinks-${result.domain}`}
                jsonPayload={result}
                csvHeaders={['Source URL', 'Source Domain', 'Target URL', 'Anchor Text', 'Follow']}
                csvRows={result.links.map((l) => [
                  l.sourceUrl,
                  l.sourceDomain,
                  l.targetUrl,
                  l.anchorText,
                  l.followType,
                ])}
              />
            </div>

            <div className="rounded-xl badge-warning p-4 text-xs leading-relaxed">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">{result.statusMessage}</p>
                  <p className="mt-1">{result.limitationNotice}</p>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                <span className="text-[var(--text-muted)]">
                  {result.mode === 'public_outbound_only' ? 'Outbound Links Found' : 'Total Backlinks'}
                </span>
                <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">
                  {result.summary.totalLinks}
                </p>
              </div>
              <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                <span className="text-[var(--text-muted)]">Referring Domains</span>
                <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">
                  {result.mode === 'public_outbound_only' ? 'Unavailable' : result.summary.referringDomains}
                </p>
              </div>
              <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                <span className="text-[var(--text-muted)]">Follow</span>
                <p className="mt-1 font-mono text-xl font-bold text-success">
                  {result.summary.followCount}
                </p>
              </div>
              <div className="workspace-elevated rounded-xl p-3.5 text-xs">
                <span className="text-[var(--text-muted)]">Nofollow</span>
                <p className="mt-1 font-mono text-xl font-bold text-warning">
                  {result.summary.nofollowCount}
                </p>
              </div>
            </div>
          </section>

          {result.links.length > 0 && (
            <section className="workspace-surface rounded-2xl p-5">
              <h3 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
                {result.mode === 'public_outbound_only'
                  ? 'Discovered Outbound External Links on Homepage'
                  : 'Backlinks Dataset'}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="py-2 pr-3 font-semibold">Source URL</th>
                      <th className="py-2 pr-3 font-semibold">Target URL</th>
                      <th className="py-2 pr-3 font-semibold">Anchor / Note</th>
                      <th className="py-2 font-semibold">Rel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {result.links.map((l, idx) => (
                      <tr key={`${l.sourceUrl}-${l.targetUrl}-${idx}`}>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-primary)] break-all">
                          {l.sourceUrl}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-accent break-all">
                          {l.targetUrl}
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--text-secondary)]">
                          {l.anchorText}
                        </td>
                        <td className="py-2.5">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${l.followType === 'follow' ? 'badge-success' : 'badge-warning'}`}>
                            {l.followType}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
