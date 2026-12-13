import { useState, type ChangeEvent, type SubmitEvent } from 'react';
import { CheckCircle2, Layers, Loader2, Upload, XCircle } from 'lucide-react';
import { MARKET_PRESETS, resolveMarketPreset } from '../../lib/config/defaults';
import type { BulkRowResult } from '../../pages/api/tools/bulk';
import { ExportActions } from '../ui/ExportActions';

type BulkToolId =
  | 'domain_age'
  | 'http_status'
  | 'redirects'
  | 'tech_stack'
  | 'seo_meta'
  | 'broken_links'
  | 'keywords';

const BULK_TOOLS: { id: BulkToolId; label: string; placeholder: string }[] = [
  {
    id: 'domain_age',
    label: 'Bulk Domain Age (RDAP)',
    placeholder: "toolscluster.in\ncloudflare.com\nastro.build",
  },
  {
    id: 'http_status',
    label: 'Bulk HTTP Status',
    placeholder: "https://toolscluster.in\nhttps://cloudflare.com",
  },
  {
    id: 'redirects',
    label: 'Bulk Redirect Tracer',
    placeholder: "http://toolscluster.in\nhttp://astro.build",
  },
  {
    id: 'tech_stack',
    label: 'Bulk Technology Detector',
    placeholder: "https://toolscluster.in\nhttps://astro.build",
  },
  {
    id: 'seo_meta',
    label: 'Bulk Title, Meta & H1 Audit',
    placeholder: "https://toolscluster.in\nhttps://astro.build",
  },
  {
    id: 'broken_links',
    label: 'Bulk Broken Link Checker',
    placeholder: "https://toolscluster.in\nhttps://cloudflare.com/nonexistent-test",
  },
  {
    id: 'keywords',
    label: 'Bulk Keyword Scorer',
    placeholder: "best crm software india\nterm life insurance calculator\nhow to build astro website",
  },
];

export function BulkToolsView() {
  const [selectedTool, setSelectedTool] = useState<BulkToolId>('domain_age');
  const [marketCountry, setMarketCountry] = useState('IN');
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BulkRowResult[]>([]);

  const activeSpec = BULK_TOOLS.find((t) => t.id === selectedTool) ?? BULK_TOOLS[0];

  const handleCsvUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.split(',')[0]?.replace(/^["']|["']$/g, '').trim())
      .filter((v) => v && !/^(domain|url|keyword)$/i.test(v));
    setInputText(lines.slice(0, 25).join('\n'));
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const items = inputText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 25);

    if (items.length === 0) {
      setError('Paste 1 to 25 items (one per line) or upload a CSV.');
      return;
    }

    setLoading(true);
    setError(null);
    setResults([]);
    setProgress({ done: 0, total: items.length });

    // Process in chunks of 5 for real live progress indicator and rate-limit safety
    const allResults: BulkRowResult[] = [];
    const chunkSize = 5;
    try {
      for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize);
        const market = resolveMarketPreset(marketCountry);
        const res = await fetch('/api/tools/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tool: selectedTool,
            items: chunk,
            country: market.countryCode,
            currency: market.currency,
          }),
        });
        const data = (await res.json()) as {
          results?: BulkRowResult[];
          error?: string;
        };
        if (!res.ok) {
          setError(data.error ?? `Batch chunk failed (HTTP ${res.status})`);
          break;
        }
        allResults.push(...(data.results ?? []));
        setResults([...allResults]);
        setProgress({ done: allResults.length, total: items.length });
      }
    } catch {
      setError('Network error while executing bulk job.');
    } finally {
      setLoading(false);
    }
  };

  const detailKeys = Array.from(
    new Set(results.flatMap((r) => Object.keys(r.details))),
  );

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap gap-1.5">
          {BULK_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => {
                setSelectedTool(tool.id);
                setResults([]);
                setError(null);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                selectedTool === tool.id
                  ? 'badge-accent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {tool.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="bulk-input"
              className="text-xs font-semibold text-[var(--text-primary)]"
            >
              Input Items (One per line, max 25 per batch)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInputText(activeSpec.placeholder)}
                className="btn-secondary h-8 rounded-lg px-2.5 text-xs"
              >
                Load Sample
              </button>
              <label className="btn-secondary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload CSV</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={(e) => void handleCsvUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <textarea
            id="bulk-input"
            rows={6}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={activeSpec.placeholder}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 font-mono text-xs text-[var(--text-primary)]"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-xs"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
              <span>{loading ? 'Processing Batch...' : `Run ${activeSpec.label}`}</span>
            </button>

            {selectedTool === 'keywords' && (
              <select
                value={marketCountry}
                onChange={(e) => setMarketCountry(e.target.value)}
                aria-label="Bulk keyword target market"
                className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
              >
                {MARKET_PRESETS.map((m) => (
                  <option key={m.countryCode} value={m.countryCode}>
                    {m.countryName} ({m.countryCode} · {m.currency})
                  </option>
                ))}
              </select>
            )}

            {progress && (
              <span className="font-mono text-xs text-[var(--text-secondary)]">
                Progress: {progress.done} / {progress.total}
              </span>
            )}
          </div>
        </form>

        {progress && loading && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all duration-200"
              style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}
      </section>

      {results.length > 0 && (
        <section className="workspace-surface rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Batch Results ({results.length})
            </h2>
            <ExportActions
              filePrefix={`bulk-${selectedTool}`}
              jsonPayload={results}
              csvHeaders={['Input', 'Status', 'Summary', ...detailKeys, 'Error']}
              csvRows={results.map((r) => [
                r.input,
                r.ok ? 'OK' : 'Error',
                r.summary,
                ...detailKeys.map((k) => r.details[k] ?? ''),
                r.error ?? '',
              ])}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2.5 pr-3 font-semibold">Input</th>
                  <th className="py-2.5 pr-3 font-semibold">State</th>
                  <th className="py-2.5 pr-3 font-semibold">Summary</th>
                  {detailKeys.slice(0, 5).map((k) => (
                    <th key={k} className="py-2.5 pr-3 font-semibold">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {results.map((row, idx) => (
                  <tr key={`${row.input}-${idx}`} className="align-top">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--text-primary)]">
                      {row.input}
                    </td>
                    <td className="py-2.5 pr-3">
                      {row.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      ) : (
                        <XCircle className="h-4 w-4 text-danger" />
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-[var(--text-secondary)]">
                      {row.summary}
                    </td>
                    {detailKeys.slice(0, 5).map((k) => (
                      <td key={k} className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-primary)]">
                        {row.details[k] !== null && row.details[k] !== undefined
                          ? String(row.details[k])
                          : '—'}
                      </td>
                    ))}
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
