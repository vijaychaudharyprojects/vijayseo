import { useEffect, useState, type SubmitEvent } from 'react';
import { ExternalLink, Info, ListTree, Loader2 } from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  MARKET_PRESETS,
  resolveEffectiveLanguage,
  resolveMarketPreset,
} from '../../lib/config/defaults';
import type { SerpApiResponse } from '../../pages/api/tools/serp';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

export function SerpAnalyzerView({
  initialQuery,
  initialCountry,
}: {
  initialQuery: string;
  initialCountry?: string;
}) {
  const [keyword, setKeyword] = useState(initialQuery);
  const [country, setCountry] = useState(initialCountry || 'IN');
  const [language, setLanguage] = useState('auto');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [manualUrlsText, setManualUrlsText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SerpApiResponse | null>(null);

  const activeMarket = resolveMarketPreset(country);
  const effectiveLang = resolveEffectiveLanguage(country, language);

  const analyzeSerp = async (
    kw: string,
    useManual = false,
    targetCountry = country,
    targetLang = language,
  ) => {
    const cleanKw = kw.trim();
    if (!cleanKw) {
      setError('Enter a target keyword to analyze SERP.');
      return;
    }

    const manualUrls = useManual
      ? manualUrlsText
          .split(/\r?\n/)
          .map((u) => u.trim())
          .filter(Boolean)
          .slice(0, 10)
      : undefined;

    if (useManual && (!manualUrls || manualUrls.length === 0)) {
      setError('Paste at least 1 public ranking URL (one per line) to inspect.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const preset = resolveMarketPreset(targetCountry);
      const res = await fetch('/api/tools/serp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: cleanKw,
          country: targetCountry,
          language: targetLang,
          device,
          searchEngine: preset.searchEngine,
          manualUrls,
        }),
      });
      const data = (await res.json()) as SerpApiResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `SERP analysis failed (HTTP ${res.status})`);
        return;
      }
      setResult(data);
    } catch {
      setError('Network error while analyzing SERP.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let resolvedCode = initialCountry || '';
    if (!resolvedCode) {
      try {
        const stored = localStorage.getItem('vijayseo:preferences');
        if (stored) {
          const parsed = JSON.parse(stored) as { countryCode?: string };
          if (parsed.countryCode) resolvedCode = parsed.countryCode;
        }
      } catch {
        // Ignore
      }
    }
    const nextCode = resolveMarketPreset(resolvedCode || 'IN').countryCode;
    setCountry(nextCode);

    if (initialQuery.trim()) {
      void analyzeSerp(initialQuery, false, nextCode, 'auto');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, initialCountry]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void analyzeSerp(keyword, manualUrlsText.trim().length > 0);
  };

  const openGoogleSerpHref = keyword.trim()
    ? `https://www.${activeMarket.searchEngine}/search?q=${encodeURIComponent(keyword.trim())}&gl=${encodeURIComponent(country.toLowerCase())}&hl=${encodeURIComponent(effectiveLang)}`
    : null;

  return (
    <div className="space-y-6">
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="relative lg:col-span-4">
              <ListTree className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Enter target keyword (e.g. jpg converter)"
                aria-label="SERP keyword"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-3.5 pl-10 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                aria-label="SERP country"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
              >
                {MARKET_PRESETS.map((m) => (
                  <option key={m.countryCode} value={m.countryCode}>
                    {m.countryName} ({m.countryCode})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="SERP language"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.code === 'auto'
                      ? `Auto (${activeMarket.defaultLang.toUpperCase()})`
                      : `${opt.label} (${opt.code})`}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={device}
                onChange={(e) => setDevice(e.target.value as 'desktop' | 'mobile')}
                aria-label="SERP device"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
              >
                <option value="desktop">Desktop</option>
                <option value="mobile">Mobile</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? 'Inspecting...' : 'Analyze SERP'}</span>
              </button>
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label
                  htmlFor="manual-serp-urls"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Manual SERP URL Inspector &amp; Real KD Calculator (Works Free Without SERP API Key)
                </label>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Open localized Google search, paste up to 10 top ranking URLs below (one per line) to
                  inspect live page titles, word count, schema, and compute SERP-verified KD.
                </p>
              </div>
              {openGoogleSerpHref && (
                <a
                  href={openGoogleSerpHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs"
                >
                  <span>Open {activeMarket.searchEngine} ({country})</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
            <textarea
              id="manual-serp-urls"
              rows={3}
              value={manualUrlsText}
              onChange={(e) => setManualUrlsText(e.target.value)}
              placeholder={"https://www.ilovepdf.com/jpg_to_pdf\nhttps://convertio.co/jpg-converter/"}
              className="mt-2 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 font-mono text-xs text-[var(--text-primary)]"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void analyzeSerp(keyword, true)}
                className="btn-secondary rounded-lg px-3 py-1.5 text-xs"
              >
                Inspect Pasted SERP URLs Live
              </button>
              <button
                type="button"
                onClick={() =>
                  setManualUrlsText(
                    'https://astro.build/\nhttps://developers.cloudflare.com/workers/',
                  )
                }
                className="btn-secondary rounded-lg px-3 py-1.5 text-xs"
              >
                Load Sample URLs
              </button>
            </div>
          </div>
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
                  SERP Breakdown for “{result.keyword}” ({result.country}/{result.language.toUpperCase()})
                </h2>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-accent">
                  Intent: {result.intent}
                </span>
                <ProvenanceBadge
                  origin={
                    result.mode === 'serp_api'
                      ? 'actual_provider'
                      : result.mode === 'manual_url_inspection'
                        ? 'public_observable'
                        : 'unavailable'
                  }
                  confidence={result.results.length > 0 ? 'high' : 'insufficient'}
                />
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {result.statusMessage}
              </p>
            </div>

            {result.results.length > 0 && (
              <ExportActions
                filePrefix={`serp-${result.keyword}-${result.country}`}
                jsonPayload={result}
                csvHeaders={['Pos', 'Domain', 'URL', 'Title', 'Page Type', 'Word Count', 'Source']}
                csvRows={result.results.map((r) => [
                  r.position,
                  r.domain,
                  r.url,
                  r.title,
                  r.pageType,
                  r.wordCount ?? '',
                  r.source,
                ])}
              />
            )}
          </div>

          {result.serpDifficultySummary && (
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="workspace-elevated rounded-xl p-3 text-xs">
                <span className="text-[var(--text-muted)]">SERP-Verified KD</span>
                <p className="mt-1 font-mono text-lg font-bold text-accent">
                  {result.serpDifficultySummary.serpKd}/100 ({result.serpDifficultySummary.label})
                </p>
              </div>
              <div className="workspace-elevated rounded-xl p-3 text-xs">
                <span className="text-[var(--text-muted)]">Mega Authority Sites</span>
                <p className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)]">
                  {result.serpDifficultySummary.megaAuthorityCount}
                </p>
              </div>
              <div className="workspace-elevated rounded-xl p-3 text-xs">
                <span className="text-[var(--text-muted)]">Weak / Thin / Forum</span>
                <p className="mt-1 font-mono text-lg font-bold text-success">
                  {result.serpDifficultySummary.weakSpotsCount}
                </p>
              </div>
              <div className="workspace-elevated rounded-xl p-3 text-xs">
                <span className="text-[var(--text-muted)]">Exact Title Match</span>
                <p className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)]">
                  {result.serpDifficultySummary.exactTitleMatchCount}
                </p>
              </div>
              <div className="workspace-elevated rounded-xl p-3 text-xs">
                <span className="text-[var(--text-muted)]">Avg Word Count</span>
                <p className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)]">
                  {result.serpDifficultySummary.avgWordCount ?? '—'}
                </p>
              </div>
            </div>
          )}

          {result.serpDifficultySummary && (
            <p className="mb-4 rounded-xl badge-info px-3.5 py-2.5 text-xs">
              <strong>Competition Verdict:</strong> {result.serpDifficultySummary.verdict}
            </p>
          )}

          {result.results.length === 0 ? (
            <div className="rounded-xl badge-warning p-4 text-xs leading-relaxed">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Live SERP API Not Configured</p>
                  <p className="mt-1">
                    Add a SERP API key in <a href="/settings" className="underline font-semibold">API Settings</a>{' '}
                    for automated SERP fetching, or use the{' '}
                    <strong>Open {activeMarket.searchEngine}</strong> button above and paste top URLs into
                    the Manual SERP URL Inspector to compute SERP-Verified KD immediately.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3 font-semibold">#</th>
                    <th className="py-2.5 pr-3 font-semibold">Page Title &amp; URL</th>
                    <th className="py-2.5 pr-3 font-semibold">Domain</th>
                    <th className="py-2.5 pr-3 font-semibold">Type</th>
                    <th className="py-2.5 pr-3 font-semibold">Words</th>
                    <th className="py-2.5 font-semibold">Snippet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {result.results.map((entry) => (
                    <tr key={`${entry.position}-${entry.url}`} className="align-top">
                      <td className="py-3 pr-3 font-mono font-bold text-accent">
                        {entry.position}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {entry.title}
                        </div>
                        <a
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[11px] text-accent hover:underline break-all"
                        >
                          {entry.url}
                        </a>
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-secondary)]">
                        {entry.domain}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-info">
                          {entry.pageType}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-primary)]">
                        {entry.wordCount ?? '—'}
                      </td>
                      <td className="py-3 max-w-xs text-[11px] text-[var(--text-secondary)]">
                        {entry.snippet}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
