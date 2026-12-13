import { useEffect, useMemo, useState, type ChangeEvent, type SubmitEvent } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Filter,
  GitCompareArrows,
  Info,
  Loader2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { MARKET_PRESETS } from '../../lib/config/defaults';
import {
  calculateOpportunityScore,
  classifyKeywordIntent,
  estimatePreliminaryDifficulty,
  matchMonetizationNiche,
} from '../../lib/seo/scoring';
import type { KeywordSuggestionRow } from '../../lib/providers/keywords';
import type { KeywordsApiResponse } from '../../pages/api/tools/keywords';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

function parseCsvRow(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === ',' || ch === '\t') && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function KeywordResearchView({
  initialQuery,
  initialCountry,
  presetMode = 'research',
}: {
  initialQuery: string;
  initialCountry?: string;
  presetMode?: 'research' | 'difficulty' | 'high-cpc';
}) {
  const [seed, setSeed] = useState(initialQuery);
  const [country, setCountry] = useState(initialCountry || 'IN');
  const [currency, setCurrency] = useState(
    MARKET_PRESETS.find((m) => m.countryCode === (initialCountry || 'IN'))?.currency ?? 'INR',
  );
  const [searchEngine, setSearchEngine] = useState('all');
  const [includeAlpha, setIncludeAlpha] = useState(false);

  // Filters
  const [minVolume, setMinVolume] = useState('');
  const [maxVolume, setMaxVolume] = useState('');
  const [minCpc, setMinCpc] = useState('');
  const [maxDifficulty, setMaxDifficulty] = useState(
    presetMode === 'difficulty' ? '45' : '100',
  );
  const [intentFilter, setIntentFilter] = useState(
    presetMode === 'high-cpc' ? 'Commercial' : 'all',
  );
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [wordCountFilter, setWordCountFilter] = useState('all');
  const [minOpportunity, setMinOpportunity] = useState('0');
  const [minCommercial, setMinCommercial] = useState(
    presetMode === 'high-cpc' ? '60' : '0',
  );
  const [quickDiffPreset, setQuickDiffPreset] = useState<string>(
    presetMode === 'difficulty' ? 'easy' : 'all',
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [responseMeta, setResponseMeta] = useState<Omit<KeywordsApiResponse, 'keywords'> | null>(
    null,
  );
  const [rows, setRows] = useState<KeywordSuggestionRow[]>([]);
  const [selectedRow, setSelectedRow] = useState<KeywordSuggestionRow | null>(null);
  const [compareList, setCompareList] = useState<KeywordSuggestionRow[]>([]);
  const [savedSet, setSavedSet] = useState<Set<string>>(new Set());
  const [copiedKw, setCopiedKw] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const runSearch = async (querySeed: string, targetCountry = country, targetCurrency = currency) => {
    const clean = querySeed.trim();
    if (!clean) {
      setError('Enter a seed keyword to research (e.g. cloud accounting software india).');
      return;
    }

    setLoading(true);
    setError(null);
    setStatusNotice(null);

    try {
      const res = await fetch('/api/tools/keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seed: clean,
          country: targetCountry,
          currency: targetCurrency,
          searchEngine,
          includeAlpha,
        }),
      });
      const data = (await res.json()) as KeywordsApiResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Keyword lookup failed (HTTP ${res.status})`);
        return;
      }
      const { keywords, ...meta } = data;
      setResponseMeta(meta);
      setRows(keywords);
      setSelectedRow(keywords[0] ?? null);
    } catch {
      setError('Network error while researching keywords.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void runSearch(initialQuery, country, currency);
    }
  }, [initialQuery]);

  const handleCountryChange = (nextCode: string) => {
    setCountry(nextCode);
    const preset = MARKET_PRESETS.find((m) => m.countryCode === nextCode);
    if (preset) {
      setCurrency(preset.currency);
    }
  };

  const handleCsvImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      setError('CSV file needs a header row and at least one keyword row.');
      return;
    }

    const headers = parseCsvRow(lines[0]).map((h) => h.toLowerCase());
    const kwIdx = headers.findIndex((h) => h.includes('keyword') || h.includes('query'));
    const volIdx = headers.findIndex(
      (h) => h.includes('volume') || h.includes('avg. monthly searches') || h.includes('clicks'),
    );
    const cpcIdx = headers.findIndex((h) => h.includes('cpc') || h.includes('top of page bid'));
    const diffIdx = headers.findIndex((h) => h.includes('difficulty') || h === 'kd');
    const compIdx = headers.findIndex((h) => h.includes('competition'));

    if (kwIdx === -1) {
      setError('Could not find a "Keyword" or "Query" column in the uploaded CSV.');
      return;
    }

    const imported: KeywordSuggestionRow[] = [];
    for (let i = 1; i < Math.min(lines.length, 201); i++) {
      const cols = parseCsvRow(lines[i]);
      const kw = (cols[kwIdx] ?? '').trim();
      if (!kw) continue;

      const rawVol = volIdx >= 0 ? Number(cols[volIdx]?.replace(/[^0-9.]/g, '')) : NaN;
      const volume = Number.isFinite(rawVol) && rawVol >= 0 ? Math.round(rawVol) : null;

      const rawCpc = cpcIdx >= 0 ? Number(cols[cpcIdx]?.replace(/[^0-9.]/g, '')) : NaN;
      const cpcVal = Number.isFinite(rawCpc) && rawCpc >= 0 ? Number(rawCpc.toFixed(2)) : null;

      const rawDiff = diffIdx >= 0 ? Number(cols[diffIdx]?.replace(/[^0-9.]/g, '')) : NaN;
      const diffOverride = Number.isFinite(rawDiff) ? rawDiff : null;

      const rawComp = compIdx >= 0 ? Number(cols[compIdx]?.replace(/[^0-9.]/g, '')) : NaN;
      const paidComp = Number.isFinite(rawComp) ? rawComp : null;

      const { intent, category, commercialIntentScore } = classifyKeywordIntent(kw);
      const diff = estimatePreliminaryDifficulty(kw, diffOverride);
      const niche = matchMonetizationNiche(kw, currency);

      const opportunity = calculateOpportunityScore({
        keyword: kw,
        searchVolume: volume,
        cpc: cpcVal ?? niche.indicativeCpc,
        currency,
        seoDifficulty: diff.difficulty,
        isDifficultyPreliminary: diff.isPreliminary,
        commercialIntentScore,
        intent,
      });

      imported.push({
        keyword: kw,
        wordCount: kw.split(/\s+/).filter(Boolean).length,
        category,
        intent,
        commercialIntentScore,
        searchVolume: volume,
        volumeNote: volume !== null ? 'Imported from user CSV dataset' : 'Not included in CSV',
        autocompleteSignal: null,
        cpc: cpcVal ?? niche.indicativeCpc,
        cpcNote: cpcVal !== null ? 'Imported CSV CPC value' : niche.note,
        currency,
        paidCompetition: paidComp,
        seoDifficulty: diff.difficulty,
        difficultyLabel: diff.label,
        isDifficultyPreliminary: diff.isPreliminary,
        opportunity,
        monetizationNiche: niche.niche,
        monetizationModels: niche.models,
        dataOrigin: volume !== null ? 'first_party_verified' : 'estimated',
        confidence: volume !== null ? 'high' : 'low',
        source: `Imported CSV (${file.name})`,
      });
    }

    setRows((prev) => {
      const merged = new Map<string, KeywordSuggestionRow>();
      for (const r of prev) merged.set(r.keyword.toLowerCase(), r);
      for (const r of imported) merged.set(r.keyword.toLowerCase(), r);
      return [...merged.values()].sort((a, b) => b.opportunity.total - a.opportunity.total);
    });
    setStatusNotice(`Imported ${imported.length} keywords from ${file.name}.`);
    setError(null);
  };

  const applyDifficultyPreset = (preset: string) => {
    setQuickDiffPreset(preset);
    if (preset === 'very_easy') {
      setMaxDifficulty('24');
      setCategoryFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    } else if (preset === 'easy') {
      setMaxDifficulty('44');
      setCategoryFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    } else if (preset === 'medium') {
      setMaxDifficulty('69');
      setCategoryFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    } else if (preset === 'high_commercial') {
      setMaxDifficulty('100');
      setIntentFilter('Commercial');
      setMinCommercial('65');
    } else if (preset === 'low_comp_high_cpc') {
      setMaxDifficulty('44');
      setMinCommercial('60');
      setIntentFilter('all');
    } else if (preset === 'questions') {
      setMaxDifficulty('100');
      setCategoryFilter('question');
      setIntentFilter('all');
    } else if (preset === 'long_tail') {
      setMaxDifficulty('100');
      setWordCountFilter('4+');
      setIntentFilter('all');
    } else {
      setMaxDifficulty('100');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    }
  };

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      const minV = minVolume ? Number(minVolume) : null;
      const maxV = maxVolume ? Number(maxVolume) : null;
      const minC = minCpc ? Number(minCpc) : null;
      const maxD = maxDifficulty ? Number(maxDifficulty) : 100;
      const minOpp = minOpportunity ? Number(minOpportunity) : 0;
      const minCom = minCommercial ? Number(minCommercial) : 0;

      if (minV !== null && (row.searchVolume === null || row.searchVolume < minV)) return false;
      if (maxV !== null && row.searchVolume !== null && row.searchVolume > maxV) return false;
      if (minC !== null && (row.cpc === null || row.cpc < minC)) return false;
      if (row.seoDifficulty > maxD) return false;
      if (row.opportunity.total < minOpp) return false;
      if (row.commercialIntentScore < minCom) return false;
      if (intentFilter !== 'all' && row.intent !== intentFilter) return false;
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      if (wordCountFilter === '1-2' && row.wordCount > 2) return false;
      if (wordCountFilter === '3' && row.wordCount !== 3) return false;
      if (wordCountFilter === '4+' && row.wordCount < 4) return false;
      return true;
    });
  }, [
    rows,
    minVolume,
    maxVolume,
    minCpc,
    maxDifficulty,
    minOpportunity,
    minCommercial,
    intentFilter,
    categoryFilter,
    wordCountFilter,
  ]);

  const handleSaveKeyword = async (row: KeywordSuggestionRow) => {
    try {
      const res = await fetch('/api/keywords/saved', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          items: [
            {
              keyword: row.keyword,
              country,
              currency: row.currency,
              searchVolume: row.searchVolume,
              cpc: row.cpc,
              seoDifficulty: row.seoDifficulty,
              opportunityScore: row.opportunity.total,
              intent: row.intent,
              dataOrigin: row.dataOrigin,
              confidence: row.confidence,
              source: row.source,
            },
          ],
        }),
      });
      if (res.ok) {
        setSavedSet((prev) => new Set(prev).add(row.keyword));
        setStatusNotice(`Saved "${row.keyword}" to D1 Saved Keywords.`);
      }
    } catch {
      setError('Failed to save keyword.');
    }
  };

  const toggleCompare = (row: KeywordSuggestionRow) => {
    setCompareList((prev) => {
      if (prev.some((p) => p.keyword === row.keyword)) {
        return prev.filter((p) => p.keyword !== row.keyword);
      }
      if (prev.length >= 4) return prev;
      return [...prev, row];
    });
  };

  const handleCopy = async (kw: string) => {
    try {
      await navigator.clipboard.writeText(kw);
      setCopiedKw(kw);
      setTimeout(() => setCopiedKw(null), 1500);
    } catch {
      // Ignore
    }
  };

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runSearch(seed);
  };

  return (
    <div className="space-y-6">
      {/* Search & Configuration Panel */}
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="relative lg:col-span-5">
              <Search className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder={
                  presetMode === 'high-cpc'
                    ? 'e.g. term life insurance, cloud crm, accounting software'
                    : 'Enter seed keyword (e.g. ai tools, best hosting india)'
                }
                aria-label="Seed keyword"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-3.5 pl-10 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="lg:col-span-3">
              <select
                value={country}
                onChange={(e) => handleCountryChange(e.target.value)}
                aria-label="Country and currency"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs font-medium text-[var(--text-primary)]"
              >
                {MARKET_PRESETS.map((m) => (
                  <option key={m.countryCode} value={m.countryCode}>
                    {m.countryName} ({m.countryCode}) · {m.currency}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={searchEngine}
                onChange={(e) => setSearchEngine(e.target.value)}
                aria-label="Search suggestion engine"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="all">Google + Bing</option>
                <option value="google-only">Google Only</option>
                <option value="bing.com">Bing Only</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loading ? 'Mining...' : 'Find Keywords'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={includeAlpha}
                  onChange={(e) => setIncludeAlpha(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                <span>Include alphabetical expansion (slower, deeper long-tails)</span>
              </label>

              <label className="btn-secondary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs">
                <Upload className="h-3.5 w-3.5" />
                <span>Import Keyword Planner / GSC CSV</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={(e) => void handleCsvImport(e)}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(presetMode === 'high-cpc'
                ? ['term life insurance india', 'b2b crm software', 'cloud accounting software', 'online mba course']
                : ['ai tools', 'best crm software india', 'solar panel installation', 'freelance invoice generator']
              ).map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setSeed(example);
                    void runSearch(example);
                  }}
                  className="btn-secondary rounded-lg px-2.5 py-1 text-[11px]"
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}
        {statusNotice && (
          <div className="mt-4 rounded-xl badge-success px-4 py-2.5 text-xs font-medium">
            {statusNotice}
          </div>
        )}
      </section>

      {/* Preset Mode Specific Info Banners */}
      {presetMode === 'high-cpc' && (
        <div className="workspace-surface rounded-2xl p-4">
          <div className="flex items-start gap-2.5 rounded-xl badge-warning p-3.5 text-xs leading-relaxed">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                CPC, AdSense RPM, and Actual Publisher Revenue Are Different Metrics
              </p>
              <p className="mt-1">
                Advertiser Cost-Per-Click (CPC) reflects auction bid prices—it does not guarantee
                AdSense RPM or earnings. Indicative niche CPC tiers shown below are low-confidence
                estimates unless supplied by a connected Google Ads / Keyword API or imported CSV.
              </p>
            </div>
          </div>
        </div>
      )}

      {presetMode === 'difficulty' && (
        <section className="workspace-surface rounded-2xl p-4">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <Filter className="h-4 w-4 text-accent" />
            <span>Low-Competition Discovery Presets</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              ['all', 'All Keywords'],
              ['very_easy', 'Very Easy (≤24)'],
              ['easy', 'Easy (≤44)'],
              ['medium', 'Medium (≤69)'],
              ['high_commercial', 'High Commercial Intent'],
              ['low_comp_high_cpc', 'Low Comp + Commercial'],
              ['questions', 'Question Keywords'],
              ['long_tail', 'Long-Tail (4+ words)'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyDifficultyPreset(id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  quickDiffPreset === id
                    ? 'badge-accent'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Provider Honesty Banner */}
      {responseMeta && (
        <div className="workspace-surface rounded-2xl p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>{responseMeta.providerStatusMessage}</span>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {responseMeta.sourcesUsed.map((s) => (
                <span key={s} className="rounded-full px-2.5 py-0.5 text-[11px] font-medium badge-info">
                  {s}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Multi-Facet Filters */}
      {rows.length > 0 && (
        <section className="workspace-surface rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <SlidersHorizontal className="h-4 w-4 text-accent" />
              <span>Filter Results ({filteredRows.length} of {rows.length})</span>
            </div>
            <ExportActions
              filePrefix={`keywords-${seed || 'research'}-${country}`}
              jsonPayload={filteredRows}
              csvHeaders={[
                'Keyword',
                'Search Volume',
                'Autocomplete Signal',
                `CPC (${currency})`,
                'Paid Competition',
                'SEO Difficulty',
                'Difficulty Status',
                'Search Intent',
                'Category',
                'Opportunity Score',
                'Commercial Intent',
                'Monetization Niche',
                'Data Source',
                'Confidence',
              ]}
              csvRows={filteredRows.map((r) => [
                r.keyword,
                r.searchVolume ?? 'Unavailable',
                r.autocompleteSignal ?? '',
                r.cpc ?? '',
                r.paidCompetition ?? '',
                r.seoDifficulty,
                r.isDifficultyPreliminary ? 'Preliminary' : 'SERP Verified',
                r.intent,
                r.category,
                r.opportunity.total,
                r.commercialIntentScore,
                r.monetizationNiche,
                r.source,
                r.confidence,
              ])}
              copyText={filteredRows.map((r) => r.keyword).join('\n')}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
            <input
              type="number"
              min="0"
              placeholder="Min Vol"
              value={minVolume}
              onChange={(e) => setMinVolume(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)]"
            />
            <input
              type="number"
              min="0"
              placeholder="Max Vol"
              value={maxVolume}
              onChange={(e) => setMaxVolume(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)]"
            />
            <input
              type="number"
              min="0"
              step="0.5"
              placeholder={`Min CPC (${currency})`}
              value={minCpc}
              onChange={(e) => setMinCpc(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)]"
            />
            <input
              type="number"
              min="0"
              max="100"
              placeholder="Max KD (0-100)"
              value={maxDifficulty}
              onChange={(e) => setMaxDifficulty(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)]"
            />
            <select
              value={intentFilter}
              onChange={(e) => setIntentFilter(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Intents</option>
              <option value="Informational">Informational</option>
              <option value="Commercial">Commercial</option>
              <option value="Transactional">Transactional</option>
            </select>
            <select
              value={wordCountFilter}
              onChange={(e) => setWordCountFilter(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-primary)]"
            >
              <option value="all">Any Words</option>
              <option value="1-2">1–2 words</option>
              <option value="3">3 words</option>
              <option value="4+">4+ words (Long-tail)</option>
            </select>
            <input
              type="number"
              min="0"
              max="100"
              placeholder="Min Opp Score"
              value={minOpportunity}
              onChange={(e) => setMinOpportunity(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)]"
            />
            <input
              type="number"
              min="0"
              max="100"
              placeholder="Min Commercial"
              value={minCommercial}
              onChange={(e) => setMinCommercial(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)]"
            />
          </div>
        </section>
      )}

      {/* Side-by-Side Comparison Strip */}
      {compareList.length > 0 && (
        <section className="workspace-surface rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <GitCompareArrows className="h-4 w-4 text-accent" />
              <span>Keyword Comparison ({compareList.length}/4)</span>
            </div>
            <button
              type="button"
              onClick={() => setCompareList([])}
              className="text-xs font-medium text-danger hover:underline"
            >
              Clear comparison
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {compareList.map((item) => (
              <div key={item.keyword} className="workspace-elevated rounded-xl p-3 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">{item.keyword}</p>
                <div className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                  <div>Opportunity: <strong className="font-mono text-accent">{item.opportunity.total}/100</strong></div>
                  <div>Difficulty: <strong className="font-mono">{item.seoDifficulty}/100</strong> ({item.difficultyLabel})</div>
                  <div>Intent: <strong>{item.intent}</strong> ({item.commercialIntentScore}/100)</div>
                  <div>Est. CPC: <strong className="font-mono">{item.cpc !== null ? `${item.currency} ${item.cpc}` : '—'}</strong></div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Keywords Table + Opportunity Breakdown Side Panel */}
      {rows.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <section className="workspace-surface rounded-2xl p-4 sm:p-5 xl:col-span-2">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3 font-semibold">Keyword</th>
                    <th className="py-2.5 pr-3 font-semibold">Volume / Demand</th>
                    <th className="py-2.5 pr-3 font-semibold">CPC ({currency})</th>
                    <th className="py-2.5 pr-3 font-semibold">Paid Comp.</th>
                    <th className="py-2.5 pr-3 font-semibold">SEO Diff.</th>
                    <th className="py-2.5 pr-3 font-semibold">Intent</th>
                    <th className="py-2.5 pr-3 font-semibold">Opp. Score</th>
                    <th className="py-2.5 pr-3 font-semibold">Source &amp; Conf.</th>
                    <th className="py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredRows.map((row) => {
                    const isSelected = selectedRow?.keyword === row.keyword;
                    const isCompared = compareList.some((c) => c.keyword === row.keyword);
                    const isSaved = savedSet.has(row.keyword);

                    return (
                      <tr
                        key={row.keyword}
                        onClick={() => setSelectedRow(row)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {row.keyword}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                            <span>{row.wordCount} words</span>
                            <span>·</span>
                            <span className="capitalize">{row.category.replace('_', ' ')}</span>
                            <span>·</span>
                            <span>{row.monetizationNiche}</span>
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-mono">
                          {row.searchVolume !== null ? (
                            <span className="font-semibold text-success">
                              {row.searchVolume.toLocaleString()}
                            </span>
                          ) : row.autocompleteSignal !== null ? (
                            <div>
                              <span className="text-[var(--text-primary)]">
                                Signal {row.autocompleteSignal}/100
                              </span>
                              <span className="block text-[10px] text-[var(--text-muted)]">
                                No Vol API
                              </span>
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)]">Unavailable</span>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono">
                          {row.cpc !== null ? (
                            <div>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {row.currency} {row.cpc.toFixed(2)}
                              </span>
                              <span className="block text-[10px] text-[var(--text-muted)]">
                                {row.confidence === 'high' ? 'Actual' : 'Est. niche'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono text-[var(--text-secondary)]">
                          {row.paidCompetition !== null ? row.paidCompetition : '—'}
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              row.seoDifficulty <= 24
                                ? 'badge-success'
                                : row.seoDifficulty <= 44
                                  ? 'badge-info'
                                  : row.seoDifficulty <= 69
                                    ? 'badge-warning'
                                    : 'badge-danger'
                            }`}
                          >
                            {row.seoDifficulty} · {row.difficultyLabel}
                          </span>
                          {row.isDifficultyPreliminary && (
                            <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">
                              Preliminary
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <span className="font-medium text-[var(--text-primary)]">
                            {row.intent}
                          </span>
                          <span className="block font-mono text-[10px] text-[var(--text-muted)]">
                            Comm: {row.commercialIntentScore}/100
                          </span>
                        </td>
                        <td className="py-3 pr-3">
                          <span className="inline-flex rounded-lg px-2 py-1 font-mono text-xs font-bold badge-accent">
                            {row.opportunity.total}/100
                          </span>
                        </td>
                        <td className="py-3 pr-3">
                          <ProvenanceBadge
                            origin={row.dataOrigin}
                            confidence={row.confidence}
                            source={row.source}
                          />
                        </td>
                        <td
                          className="py-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Save keyword to D1"
                              onClick={() => void handleSaveKeyword(row)}
                              className="btn-secondary flex h-7 w-7 items-center justify-center rounded-md"
                            >
                              {isSaved ? (
                                <Check className="h-3.5 w-3.5 text-success" />
                              ) : (
                                <Bookmark className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Copy keyword"
                              onClick={() => void handleCopy(row.keyword)}
                              className="btn-secondary flex h-7 w-7 items-center justify-center rounded-md"
                            >
                              {copiedKw === row.keyword ? (
                                <Check className="h-3.5 w-3.5 text-success" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Add to side-by-side comparison"
                              onClick={() => toggleCompare(row)}
                              className={`flex h-7 w-7 items-center justify-center rounded-md border text-xs ${
                                isCompared
                                  ? 'badge-accent'
                                  : 'btn-secondary'
                              }`}
                            >
                              <GitCompareArrows className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Explainable Opportunity Score Breakdown Panel */}
          <aside className="workspace-surface rounded-2xl p-5">
            {selectedRow ? (
              <div className="space-y-4">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-accent">
                    <Sparkles className="h-3 w-3" />
                    Opportunity Score Methodology
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-[var(--text-primary)]">
                    {selectedRow.keyword}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Score: <strong className="font-mono text-accent">{selectedRow.opportunity.total}/100</strong>{' '}
                    {selectedRow.opportunity.isPreliminary ? '(Preliminary)' : '(SERP + Volume Verified)'}
                  </p>
                </div>

                <div className="space-y-3">
                  {selectedRow.opportunity.factors.map((factor) => (
                    <div key={factor.name} className="workspace-elevated rounded-xl p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {factor.name} ({factor.weight}%)
                        </span>
                        <span className="font-mono font-bold text-accent">
                          {factor.score}/100
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                        <div
                          className="h-full rounded-full bg-indigo-500"
                          style={{ width: `${factor.score}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {factor.explanation}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-semibold text-[var(--text-primary)]">Monetization Fit</p>
                  <p className="mt-1">
                    Niche: <strong>{selectedRow.monetizationNiche}</strong> · Models:{' '}
                    {selectedRow.monetizationModels.join(', ')}
                  </p>
                  <p className="mt-1">{selectedRow.cpcNote}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/serp?q=${encodeURIComponent(selectedRow.keyword)}`}
                    className="btn-primary inline-flex h-9 items-center justify-center rounded-lg px-3 text-xs"
                  >
                    Analyze SERP →
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleSaveKeyword(selectedRow)}
                    className="btn-secondary inline-flex h-9 items-center justify-center rounded-lg px-3 text-xs"
                  >
                    Save to Project
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                Select any keyword row to inspect its 0–100 Opportunity Score breakdown.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
