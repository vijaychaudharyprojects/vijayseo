import { useEffect, useState, type ChangeEvent, type SubmitEvent } from 'react';
import { AlertCircle, Clock, Info, Loader2, Upload } from 'lucide-react';
import type { DomainAgeBatchItem } from '../../pages/api/tools/domain-age';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

export function DomainAgeView({ initialQuery }: { initialQuery: string }) {
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [singleInput, setSingleInput] = useState(initialQuery);
  const [bulkInput, setBulkInput] = useState(initialQuery ? initialQuery : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<DomainAgeBatchItem[]>([]);

  const checkDomains = async (domains: string[]) => {
    const cleanList = domains
      .map((d) => d.trim())
      .filter(Boolean)
      .slice(0, 25);

    if (cleanList.length === 0) {
      setError('Enter at least one valid domain name (e.g. toolscluster.in).');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/domain-age', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domains: cleanList }),
      });
      const data = (await res.json()) as {
        results?: DomainAgeBatchItem[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? `Lookup failed (HTTP ${res.status})`);
        return;
      }
      setResults(data.results ?? []);
    } catch {
      setError('Network error while checking RDAP domain age.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void checkDomains([initialQuery]);
    }
  }, [initialQuery]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (mode === 'single') {
      void checkDomains([singleInput]);
    } else {
      const lines = bulkInput
        .split(/[\r\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      void checkDomains(lines);
    }
  };

  const handleCsvUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.split(',')[0]?.replace(/^["']|["']$/g, '').trim())
      .filter((v) => v && !/^domain|url$/i.test(v));
    setMode('bulk');
    setBulkInput(lines.slice(0, 25).join('\n'));
  };

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${
                mode === 'single'
                  ? 'badge-accent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              Single Domain
            </button>
            <button
              type="button"
              onClick={() => setMode('bulk')}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${
                mode === 'bulk'
                  ? 'badge-accent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              Bulk Checker (Up to 25)
            </button>
          </div>

          <label className="btn-secondary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs">
            <Upload className="h-3.5 w-3.5" />
            <span>Import CSV</span>
            <input
              type="file"
              accept=".csv,.txt"
              onChange={(e) => void handleCsvUpload(e)}
              className="sr-only"
            />
          </label>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'single' ? (
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={singleInput}
                onChange={(e) => setSingleInput(e.target.value)}
                placeholder="Enter domain or URL (e.g. toolscluster.in, example.com)"
                aria-label="Domain name or URL"
                className="h-11 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 text-sm text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={loading}
                className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? 'Checking RDAP...' : 'Check Domain Age'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={5}
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder="Enter one domain or URL per line (max 25 per batch)..."
                aria-label="Bulk domain list"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 font-mono text-xs text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={loading}
                className="btn-primary inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? 'Running RDAP Batch...' : 'Check All Domains'}</span>
              </button>
            </div>
          )}
        </form>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-4 flex items-start gap-2 rounded-xl badge-info px-3.5 py-2.5 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Queries authoritative public RDAP registries (including NIXI for <code>.in</code>,
            Verisign for <code>.com/.net</code>, and IANA <code>rdap.org</code>). Domain
            registration age reflects registry creation—not necessarily when a site first launched.
          </span>
        </div>
      </section>

      {results.length > 0 && (
        <section className="workspace-surface rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                RDAP Domain Age Results ({results.length})
              </h2>
            </div>

            <ExportActions
              filePrefix="domain-age-report"
              jsonPayload={results}
              csvHeaders={[
                'Input',
                'Apex Domain',
                'Domain Age',
                'Total Days',
                'Creation Date',
                'Expiry Date',
                'Last Updated',
                'Registrar',
                'Nameservers',
                'Source',
              ]}
              csvRows={results.map((item) => [
                item.input,
                item.rdap?.apexDomain ?? '',
                item.rdap?.age?.formatted ?? item.error ?? 'Unavailable',
                item.rdap?.age?.totalDays ?? '',
                item.rdap?.creationDate ?? '',
                item.rdap?.expirationDate ?? '',
                item.rdap?.lastUpdatedDate ?? '',
                item.rdap?.registrar ?? '',
                item.rdap?.nameservers.join('; ') ?? '',
                item.rdap?.provenance.source ?? 'Validation',
              ])}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-semibold">Domain</th>
                  <th className="py-2.5 pr-4 font-semibold">Domain Age</th>
                  <th className="py-2.5 pr-4 font-semibold">Created</th>
                  <th className="py-2.5 pr-4 font-semibold">Expires</th>
                  <th className="py-2.5 pr-4 font-semibold">Registrar</th>
                  <th className="py-2.5 pr-4 font-semibold">Nameservers</th>
                  <th className="py-2.5 font-semibold">Provenance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {results.map((item, idx) => (
                  <tr key={`${item.input}-${idx}`} className="align-top">
                    <td className="py-3 pr-4 font-mono font-semibold text-[var(--text-primary)]">
                      {item.rdap?.apexDomain ?? item.input}
                      {item.cached && (
                        <span className="ml-1.5 rounded px-1.5 py-0.5 text-[10px] badge-info">
                          Cached
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono">
                      {!item.ok ? (
                        <span className="text-danger">{item.error}</span>
                      ) : item.rdap?.age ? (
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {item.rdap.age.formatted}
                          </span>
                          <span className="block text-[11px] text-[var(--text-muted)]">
                            {item.rdap.age.totalDays.toLocaleString()} days
                          </span>
                        </div>
                      ) : (
                        <span className="text-[var(--text-muted)]">Unavailable</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[var(--text-secondary)]">
                      {item.rdap?.creationDate?.slice(0, 10) ?? '—'}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[var(--text-secondary)]">
                      {item.rdap?.expirationDate?.slice(0, 10) ?? '—'}
                    </td>
                    <td className="py-3 pr-4 text-[var(--text-secondary)]">
                      {item.rdap?.registrar ?? 'Redacted / Unavailable'}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[var(--text-muted)]">
                      {item.rdap?.nameservers.slice(0, 2).join(', ') || '—'}
                    </td>
                    <td className="py-3">
                      {item.rdap ? (
                        <ProvenanceBadge
                          origin={item.rdap.provenance.origin}
                          confidence={item.rdap.provenance.confidence}
                          source={item.rdap.provenance.source}
                        />
                      ) : (
                        <span className="rounded px-2 py-0.5 text-[10px] badge-danger">
                          Blocked / Invalid
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
