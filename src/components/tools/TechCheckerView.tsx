import { useEffect, useState, type SubmitEvent } from 'react';
import { AlertCircle, CheckCircle2, Cpu, Loader2, RefreshCw } from 'lucide-react';
import type { TechStackResponse } from '../../pages/api/tools/tech-stack';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

export function TechCheckerView({ initialQuery }: { initialQuery: string }) {
  const [target, setTarget] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TechStackResponse | null>(null);

  const inspectTech = async (value: string, refresh = false) => {
    const clean = value.trim();
    if (!clean) {
      setError('Enter a website URL or domain.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/tech-stack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: clean, refresh }),
      });
      const data = (await res.json()) as TechStackResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Tech inspection failed (HTTP ${res.status})`);
        return;
      }
      setResult(data);
    } catch {
      setError('Network error while checking technology stack.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void inspectTech(initialQuery);
    }
  }, [initialQuery]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void inspectTech(target);
  };

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Cpu className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="https://example.com or domain.in"
              aria-label="Website URL for technology inspection"
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-3.5 pl-10 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{loading ? 'Scanning...' : 'Detect Technologies'}</span>
            </button>
            {result && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void inspectTech(target, true)}
                className="btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {result && (
        <div className="space-y-6">
          <div className="workspace-surface flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-base font-bold text-[var(--text-primary)]">
                  {result.hostname}
                </span>
                <ProvenanceBadge
                  origin="public_observable"
                  confidence={result.httpStatus > 0 ? 'high' : 'low'}
                  source="HTTP Headers + HTML + DNS"
                />
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                HTTP {result.httpStatus || 'ERR'} · Server: {result.serverHeader ?? 'Not disclosed'} ·
                Response {result.responseTimeMs}ms
              </p>
            </div>
            <ExportActions
              filePrefix={`tech-${result.hostname}`}
              jsonPayload={result}
              csvHeaders={['Technology', 'Category', 'Certainty', 'Confidence', 'Evidence']}
              csvRows={[
                ...result.technologies.detected,
                ...result.technologies.possible,
              ].map((t) => [t.name, t.category, t.certainty, t.confidence, t.evidence])}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="workspace-surface rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold text-success">
                Detected Technologies ({result.technologies.detected.length})
              </h2>
              {result.technologies.detected.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No unambiguous technology signatures detected.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {result.technologies.detected.map((item) => (
                    <div
                      key={item.name}
                      className="workspace-elevated rounded-xl p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-success" />
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {item.name}
                          </span>
                        </div>
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-accent">
                          {item.category}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                        Evidence: {item.evidence}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="workspace-surface rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold text-warning">
                Possible Technologies ({result.technologies.possible.length})
              </h2>
              {result.technologies.possible.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No additional heuristic or indirect technology matches found.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {result.technologies.possible.map((item) => (
                    <div
                      key={item.name}
                      className="workspace-elevated rounded-xl p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {item.name}
                        </span>
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-warning">
                          {item.category} · Possible
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                        Signal: {item.evidence}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
