import { useState, type ChangeEvent, type SubmitEvent } from 'react';
import { GitCompareArrows, Info, Loader2, Upload } from 'lucide-react';
import type { GapKeywordEntry } from '../../pages/api/tools/keyword-gap';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

interface GapResponse {
  myDomain: string;
  competitorDomain: string;
  mode: 'imported_rankings' | 'live_content_topic_gap';
  statusMessage: string;
  counts: {
    competitorOnly: number;
    shared: number;
    myOnly: number;
    commercialGaps: number;
    longTailGaps: number;
  };
  entries: GapKeywordEntry[];
}

export function KeywordGapView() {
  const [myDomain, setMyDomain] = useState('');
  const [competitorDomain, setCompetitorDomain] = useState('');
  const [myKeywordsText, setMyKeywordsText] = useState('');
  const [compKeywordsText, setCompKeywordsText] = useState('');
  const [bucketFilter, setBucketFilter] = useState<string>('competitor_only');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GapResponse | null>(null);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!myDomain.trim() || !competitorDomain.trim()) {
      setError('Enter both your domain and a competitor domain.');
      return;
    }

    setLoading(true);
    setError(null);
    const parseLines = (raw: string) =>
      raw
        .split(/\r?\n/)
        .map((l) => l.split(',')[0]?.trim())
        .filter(Boolean);

    try {
      const res = await fetch('/api/tools/keyword-gap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          myDomain: myDomain.trim(),
          competitorDomain: competitorDomain.trim(),
          myKeywords: myKeywordsText.trim() ? parseLines(myKeywordsText) : undefined,
          competitorKeywords: compKeywordsText.trim()
            ? parseLines(compKeywordsText)
            : undefined,
        }),
      });
      const data = (await res.json()) as GapResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Gap analysis failed (HTTP ${res.status})`);
        return;
      }
      setResult(data);
    } catch {
      setError('Network error while analyzing keyword gaps.');
    } finally {
      setLoading(false);
    }
  };

  const visibleEntries = (result?.entries ?? []).filter((e) =>
    bucketFilter === 'all'
      ? true
      : bucketFilter === 'commercial'
        ? e.bucket === 'competitor_only' && e.commercialScore >= 60
        : bucketFilter === 'long_tail'
          ? e.bucket === 'competitor_only' && e.isLongTail
          : e.bucket === bucketFilter,
  );

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <input
              type="text"
              value={myDomain}
              onChange={(e) => setMyDomain(e.target.value)}
              placeholder="Your website domain (e.g. toolscluster.in)"
              aria-label="Your domain"
              className="h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 text-sm text-[var(--text-primary)]"
            />
            <input
              type="text"
              value={competitorDomain}
              onChange={(e) => setCompetitorDomain(e.target.value)}
              placeholder="Competitor domain (e.g. smallseotools.com)"
              aria-label="Competitor domain"
              className="h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Optional: Your Ranked Queries (GSC / CSV, 1 per line)
                </label>
                <label className="btn-secondary inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px]">
                  <Upload className="h-3 w-3" />
                  <span>CSV</span>
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      void f.text().then((txt) => {
                        const rows = txt
                          .split(/\r?\n/)
                          .slice(1, 500)
                          .map((l) => l.split(',')[0]?.replace(/^["']|["']$/g, '').trim())
                          .filter(Boolean);
                        setMyKeywordsText(rows.join('\n'));
                      });
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <textarea
                rows={4}
                value={myKeywordsText}
                onChange={(e) => setMyKeywordsText(e.target.value)}
                placeholder="Leave blank to compare live homepage title/heading topics..."
                className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 text-xs text-[var(--text-primary)]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Optional: Competitor Queries (CSV / list, 1 per line)
                </label>
                <label className="btn-secondary inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px]">
                  <Upload className="h-3 w-3" />
                  <span>CSV</span>
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      void f.text().then((txt) => {
                        const rows = txt
                          .split(/\r?\n/)
                          .slice(1, 500)
                          .map((l) => l.split(',')[0]?.replace(/^["']|["']$/g, '').trim())
                          .filter(Boolean);
                        setCompKeywordsText(rows.join('\n'));
                      });
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <textarea
                rows={4}
                value={compKeywordsText}
                onChange={(e) => setCompKeywordsText(e.target.value)}
                placeholder="Leave blank to extract competitor live title/H1/H2 topics..."
                className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GitCompareArrows className="h-4 w-4" />
            )}
            <span>{loading ? 'Analyzing Gaps...' : 'Find Keyword & Topic Gaps'}</span>
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}
      </section>

      {result && (
        <section className="workspace-surface rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Gap Results: {result.myDomain} vs {result.competitorDomain}
                </h2>
                <ProvenanceBadge
                  origin={
                    result.mode === 'imported_rankings'
                      ? 'first_party_verified'
                      : 'public_observable'
                  }
                  confidence={result.mode === 'imported_rankings' ? 'high' : 'medium'}
                />
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
                {result.statusMessage}
              </p>
            </div>
            <ExportActions
              filePrefix={`keyword-gap-${result.myDomain}-vs-${result.competitorDomain}`}
              jsonPayload={result}
              csvHeaders={['Keyword / Topic', 'Bucket', 'Intent', 'Commercial Score', 'Long-Tail', 'Source']}
              csvRows={visibleEntries.map((e) => [
                e.keyword,
                e.bucket,
                e.intent,
                e.commercialScore,
                e.isLongTail,
                e.source,
              ])}
            />
          </div>

          <div className="mb-4 flex flex-wrap gap-2">
            {[
              ['competitor_only', `Competitor Gaps (${result.counts.competitorOnly})`],
              ['commercial', `Commercial Gaps (${result.counts.commercialGaps})`],
              ['long_tail', `Long-Tail Gaps (${result.counts.longTailGaps})`],
              ['shared', `Shared (${result.counts.shared})`],
              ['my_only', `Yours Only (${result.counts.myOnly})`],
              ['all', `All (${result.entries.length})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBucketFilter(id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  bucketFilter === id
                    ? 'badge-accent'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-semibold">Keyword / Topic</th>
                  <th className="py-2.5 pr-4 font-semibold">Coverage</th>
                  <th className="py-2.5 pr-4 font-semibold">Intent</th>
                  <th className="py-2.5 pr-4 font-semibold">Commercial</th>
                  <th className="py-2.5 font-semibold">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {visibleEntries.map((entry) => (
                  <tr key={`${entry.bucket}-${entry.keyword}`}>
                    <td className="py-2.5 pr-4 font-semibold text-[var(--text-primary)]">
                      {entry.keyword}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          entry.bucket === 'competitor_only'
                            ? 'badge-warning'
                            : entry.bucket === 'shared'
                              ? 'badge-success'
                              : 'badge-info'
                        }`}
                      >
                        {entry.bucket.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-[var(--text-secondary)]">{entry.intent}</td>
                    <td className="py-2.5 pr-4 font-mono text-[var(--text-primary)]">
                      {entry.commercialScore}/100
                    </td>
                    <td className="py-2.5 text-[11px] text-[var(--text-muted)]">{entry.source}</td>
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
