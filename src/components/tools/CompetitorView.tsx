import { useEffect, useState, type SubmitEvent } from 'react';
import { Loader2, Swords } from 'lucide-react';
import type { CompetitorSnapshot } from '../../pages/api/tools/competitors';
import { HorizontalBarList } from '../charts/Charts';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

interface CompetitorResponse {
  primary: CompetitorSnapshot;
  competitor: CompetitorSnapshot;
  comparedAt: string;
}

export function CompetitorView({
  initialMy,
  initialComp,
}: {
  initialMy: string;
  initialComp: string;
}) {
  const [myDomain, setMyDomain] = useState(initialMy);
  const [competitorDomain, setCompetitorDomain] = useState(initialComp);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompetitorResponse | null>(null);

  const runCompare = async (mine: string, comp: string) => {
    if (!mine.trim() || !comp.trim()) {
      setError('Enter both your domain and a competitor domain.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ myDomain: mine.trim(), competitorDomain: comp.trim() }),
      });
      const data = (await res.json()) as CompetitorResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Comparison failed (HTTP ${res.status})`);
        return;
      }
      setResult(data);
    } catch {
      setError('Network error while comparing domains.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialMy.trim() && initialComp.trim()) {
      void runCompare(initialMy, initialComp);
    }
  }, [initialMy, initialComp]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runCompare(myDomain, competitorDomain);
  };

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-5">
          <input
            type="text"
            value={myDomain}
            onChange={(e) => setMyDomain(e.target.value)}
            placeholder="Your domain (e.g. toolscluster.in)"
            aria-label="Your domain"
            className="h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 text-sm text-[var(--text-primary)] md:col-span-2"
          />
          <input
            type="text"
            value={competitorDomain}
            onChange={(e) => setCompetitorDomain(e.target.value)}
            placeholder="Competitor domain (e.g. smallseotools.com)"
            aria-label="Competitor domain"
            className="h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 text-sm text-[var(--text-primary)] md:col-span-2"
          />
          <button
            type="submit"
            disabled={loading}
            className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Swords className="h-4 w-4" />}
            <span>{loading ? 'Comparing...' : 'Compare'}</span>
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
          <div className="workspace-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                {result.primary.domain} vs {result.competitor.domain}
              </span>
              <ProvenanceBadge
                origin="public_observable"
                confidence="high"
                source="RDAP + DoH + Edge HTML Inspector"
              />
            </div>
            <ExportActions
              filePrefix={`competitors-${result.primary.domain}-vs-${result.competitor.domain}`}
              jsonPayload={result}
            />
          </div>

          {/* Visual On-Page Health Comparison */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="workspace-surface rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
                On-Page SEO Health Score Comparison
              </h2>
              <HorizontalBarList
                maxValue={100}
                items={[
                  {
                    label: result.primary.domain,
                    value: result.primary.onPageScore,
                    displayValue: `${result.primary.onPageScore}/100`,
                    tone: 'accent',
                  },
                  {
                    label: result.competitor.domain,
                    value: result.competitor.onPageScore,
                    displayValue: `${result.competitor.onPageScore}/100`,
                    tone: 'success',
                  },
                ]}
              />
            </section>
            <section className="workspace-surface rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
                Homepage Content Depth (Word Count)
              </h2>
              <HorizontalBarList
                items={[
                  {
                    label: result.primary.domain,
                    value: result.primary.wordCount,
                    displayValue: `${result.primary.wordCount} words`,
                    tone: 'accent',
                  },
                  {
                    label: result.competitor.domain,
                    value: result.competitor.wordCount,
                    displayValue: `${result.competitor.wordCount} words`,
                    tone: 'warning',
                  },
                ]}
              />
            </section>
          </div>

          <section className="workspace-surface rounded-2xl p-5">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 pr-4 font-semibold">Metric</th>
                    <th className="py-2.5 pr-4 font-semibold font-mono text-accent">
                      {result.primary.domain} (Yours)
                    </th>
                    <th className="py-2.5 font-semibold font-mono text-success">
                      {result.competitor.domain} (Competitor)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {[
                    ['Domain Age (RDAP)', result.primary.ageFormatted ?? 'Unavailable', result.competitor.ageFormatted ?? 'Unavailable'],
                    ['Creation Date', result.primary.creationDate ?? 'Unavailable', result.competitor.creationDate ?? 'Unavailable'],
                    ['HTTP Status / HTTPS', `HTTP ${result.primary.httpStatus} (${result.primary.httpsEnabled ? 'HTTPS' : 'HTTP'})`, `HTTP ${result.competitor.httpStatus} (${result.competitor.httpsEnabled ? 'HTTPS' : 'HTTP'})`],
                    ['Response Latency', `${result.primary.responseTimeMs}ms`, `${result.competitor.responseTimeMs}ms`],
                    ['On-Page Health Score', `${result.primary.onPageScore}/100`, `${result.competitor.onPageScore}/100`],
                    ['Homepage Word Count', `${result.primary.wordCount}`, `${result.competitor.wordCount}`],
                    ['H1 / H2 Headings', `${result.primary.h1Count} H1 · ${result.primary.h2Count} H2`, `${result.competitor.h1Count} H1 · ${result.competitor.h2Count} H2`],
                    ['Images Missing Alt', `${result.primary.imagesMissingAlt} / ${result.primary.imagesTotal}`, `${result.competitor.imagesMissingAlt} / ${result.competitor.imagesTotal}`],
                    ['Links (Int / Ext)', `${result.primary.internalLinks} / ${result.primary.externalLinks}`, `${result.competitor.internalLinks} / ${result.competitor.externalLinks}`],
                    ['Sitemap URLs', `${result.primary.sitemapUrls}`, `${result.competitor.sitemapUrls}`],
                    ['Structured Data', result.primary.schemaTypes.join(', ') || 'None', result.competitor.schemaTypes.join(', ') || 'None'],
                    ['Detected Stack', result.primary.technologies.join(', ') || 'None', result.competitor.technologies.join(', ') || 'None'],
                    ['Traffic & Backlinks', 'Unavailable (Requires API / GSC)', 'Unavailable (Requires API)'],
                  ].map(([metric, mine, comp]) => (
                    <tr key={metric}>
                      <td className="py-2.5 pr-4 font-semibold text-[var(--text-secondary)]">
                        {metric}
                      </td>
                      <td className="py-2.5 pr-4 text-[var(--text-primary)]">{mine}</td>
                      <td className="py-2.5 text-[var(--text-primary)]">{comp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
