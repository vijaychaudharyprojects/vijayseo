import { useEffect, useMemo, useState, type ChangeEvent, type SubmitEvent } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  Filter,
  GitCompareArrows,
  Hammer,
  Info,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  MARKET_PRESETS,
  resolveMarketPreset,
} from '../../lib/config/defaults';
import type { ExpansionBatch, KeywordSuggestionRow } from '../../lib/providers/keywords';
import {
  calculateOpportunityScore,
  classifyKeywordIntent,
  estimatePreliminaryDifficulty,
  matchMonetizationNiche,
} from '../../lib/seo/scoring';
import { buildToolWebsiteBlueprint } from '../../lib/seo/tool-blueprint';
import type { KeywordsApiResponse } from '../../pages/api/tools/keywords';
import type { SerpApiResponse } from '../../pages/api/tools/serp';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

type SortOption = 'opportunity' | 'demand' | 'cpc' | 'kd_asc';
type InspectorTab = 'opportunity' | 'kd' | 'tool_guide';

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
  const [language, setLanguage] = useState('auto');
  const [currency, setCurrency] = useState(
    resolveMarketPreset(initialCountry || 'IN').currency,
  );
  const [searchEngine, setSearchEngine] = useState('all');
  const [includeAlpha, setIncludeAlpha] = useState(true);

  // Filters & sorting
  const [minVolume, setMinVolume] = useState('');
  const [maxVolume, setMaxVolume] = useState('');
  const [minCpc, setMinCpc] = useState('');
  const [maxDifficulty, setMaxDifficulty] = useState(
    presetMode === 'difficulty' ? '45' : '100',
  );
  const [intentFilter, setIntentFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [wordCountFilter, setWordCountFilter] = useState('all');
  const [minOpportunity, setMinOpportunity] = useState('0');
  const [minCommercial, setMinCommercial] = useState('0');
  const [sortBy, setSortBy] = useState<SortOption>(
    presetMode === 'high-cpc'
      ? 'cpc'
      : presetMode === 'difficulty'
        ? 'kd_asc'
        : 'opportunity',
  );
  const [quickDiffPreset, setQuickDiffPreset] = useState<string>(
    presetMode === 'difficulty' ? 'easy' : 'all',
  );

  // Data state
  const [loading, setLoading] = useState(false);
  const [expandingBatch, setExpandingBatch] = useState<ExpansionBatch | null>(null);
  const [completedBatches, setCompletedBatches] = useState<Set<ExpansionBatch>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [responseMeta, setResponseMeta] = useState<Omit<KeywordsApiResponse, 'keywords'> | null>(
    null,
  );
  const [rows, setRows] = useState<KeywordSuggestionRow[]>([]);
  const [selectedRow, setSelectedRow] = useState<KeywordSuggestionRow | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(
    presetMode === 'difficulty' ? 'kd' : 'opportunity',
  );
  const [compareList, setCompareList] = useState<KeywordSuggestionRow[]>([]);
  const [savedSet, setSavedSet] = useState<Set<string>>(new Set());
  const [copiedKw, setCopiedKw] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Live SERP KD Check inside inspector
  const [serpLoading, setSerpLoading] = useState(false);
  const [serpManualUrls, setSerpManualUrls] = useState('');
  const [serpCheckResult, setSerpCheckResult] = useState<SerpApiResponse | null>(null);

  const activeMarket = useMemo(() => resolveMarketPreset(country), [country]);

  // Sync workspace default country when no explicit ?country= query param was supplied
  useEffect(() => {
    let targetCountry = initialCountry || '';
    if (!targetCountry) {
      try {
        const stored = localStorage.getItem('vijayseo:preferences');
        if (stored) {
          const parsed = JSON.parse(stored) as { countryCode?: string };
          if (parsed.countryCode) {
            targetCountry = parsed.countryCode;
          }
        }
      } catch {
        // Ignore storage errors
      }
    }
    const resolved = resolveMarketPreset(targetCountry || 'IN');
    setCountry(resolved.countryCode);
    setCurrency(resolved.currency);

    if (initialQuery.trim()) {
      void runSearch(initialQuery, resolved.countryCode, resolved.currency, 'auto');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, initialCountry]);

  const runSearch = async (
    querySeed: string,
    targetCountry = country,
    targetCurrency = currency,
    targetLanguage = language,
    batch: ExpansionBatch = 'standard',
    mergeExisting = false,
  ) => {
    const clean = querySeed.trim();
    if (!clean) {
      setError('Enter a seed keyword to research (e.g. jpg converter, ai tools, term life insurance).');
      return;
    }

    if (mergeExisting) {
      setExpandingBatch(batch);
    } else {
      setLoading(true);
      setCompletedBatches(new Set(['standard']));
      setSerpCheckResult(null);
    }
    setError(null);
    setStatusNotice(null);

    try {
      const res = await fetch('/api/tools/keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seed: clean,
          country: targetCountry,
          language: targetLanguage,
          currency: targetCurrency,
          searchEngine,
          includeAlpha,
          expansionBatch: batch,
        }),
      });
      const data = (await res.json()) as KeywordsApiResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Keyword lookup failed (HTTP ${res.status})`);
        return;
      }
      const { keywords, ...meta } = data;
      setResponseMeta(meta);

      if (mergeExisting) {
        setRows((prev) => {
          const merged = new Map<string, KeywordSuggestionRow>();
          for (const r of prev) merged.set(r.keyword.toLowerCase(), r);
          let added = 0;
          for (const r of keywords) {
            const key = r.keyword.toLowerCase();
            if (!merged.has(key)) {
              merged.set(key, r);
              added += 1;
            }
          }
          setStatusNotice(
            `Expanded with +${added} new keywords (${merged.size} total for ${targetCountry}/${meta.language}).`,
          );
          return [...merged.values()];
        });
        setCompletedBatches((prev) => new Set(prev).add(batch));
      } else {
        setRows(keywords);
        setSelectedRow(keywords[0] ?? null);
      }
    } catch {
      setError('Network error while researching keywords.');
    } finally {
      setLoading(false);
      setExpandingBatch(null);
    }
  };

  const handleCountryChange = (nextCode: string) => {
    setCountry(nextCode);
    const preset = resolveMarketPreset(nextCode);
    setCurrency(preset.currency);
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
    for (let i = 1; i < Math.min(lines.length, 301); i++) {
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
      const diff = estimatePreliminaryDifficulty(kw, diffOverride, { countryCode: country });
      const niche = matchMonetizationNiche(kw, currency, country);

      const opportunity = calculateOpportunityScore({
        keyword: kw,
        searchVolume: volume,
        cpc: cpcVal ?? niche.indicativeCpc,
        currency,
        countryCode: country,
        seoDifficulty: diff.difficulty,
        isDifficultyPreliminary: diff.isPreliminary,
        commercialIntentScore,
        intent,
      });

      imported.push({
        keyword: kw,
        language: responseMeta?.language ?? activeMarket.defaultLang,
        wordCount: kw.split(/\s+/).filter(Boolean).length,
        category,
        intent,
        commercialIntentScore,
        searchVolume: volume,
        estimatedDemandTier:
          volume !== null
            ? volume >= 10000
              ? 'Very High'
              : volume >= 1000
                ? 'High'
                : volume >= 100
                  ? 'Medium'
                  : 'Low'
            : 'Medium',
        estimatedVolumeRange:
          volume !== null ? `${volume.toLocaleString()} /mo (CSV)` : 'Imported without vol',
        volumeNote: volume !== null ? 'Imported from user CSV dataset' : 'Not included in CSV',
        autocompleteSignal: null,
        cpc: cpcVal ?? niche.indicativeCpc,
        cpcRange: cpcVal !== null ? null : niche.indicativeRange,
        rpmTier: niche.rpmTier,
        cpcNote: cpcVal !== null ? 'Imported CSV CPC value' : niche.note,
        currency,
        paidCompetition: paidComp,
        seoDifficulty: diff.difficulty,
        difficultyLabel: diff.label,
        difficultyFactors: diff.factors,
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
      return [...merged.values()];
    });
    setStatusNotice(`Imported ${imported.length} keywords from ${file.name}.`);
    setError(null);
  };

  const applyDifficultyPreset = (preset: string) => {
    setQuickDiffPreset(preset);
    if (preset === 'use_tool') {
      setMaxDifficulty('100');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('Use / Tool');
      setMinCommercial('0');
    } else if (preset === 'very_easy') {
      setMaxDifficulty('24');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    } else if (preset === 'easy') {
      setMaxDifficulty('44');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    } else if (preset === 'medium') {
      setMaxDifficulty('69');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    } else if (preset === 'high_commercial') {
      setMaxDifficulty('100');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('all');
      setMinCommercial('65');
    } else if (preset === 'low_comp_tool') {
      setMaxDifficulty('45');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('Use / Tool');
      setMinCommercial('0');
    } else if (preset === 'questions') {
      setMaxDifficulty('100');
      setCategoryFilter('question');
      setWordCountFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    } else if (preset === 'long_tail') {
      setMaxDifficulty('100');
      setCategoryFilter('all');
      setWordCountFilter('4+');
      setIntentFilter('all');
      setMinCommercial('0');
    } else {
      setMaxDifficulty('100');
      setCategoryFilter('all');
      setWordCountFilter('all');
      setIntentFilter('all');
      setMinCommercial('0');
    }
  };

  const filteredRows = useMemo(() => {
    const filtered = rows.filter((row) => {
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

    const sorted = [...filtered];
    if (sortBy === 'cpc') {
      sorted.sort((a, b) => (b.cpc ?? -1) - (a.cpc ?? -1) || b.opportunity.total - a.opportunity.total);
    } else if (sortBy === 'kd_asc') {
      sorted.sort((a, b) => a.seoDifficulty - b.seoDifficulty || b.opportunity.total - a.opportunity.total);
    } else if (sortBy === 'demand') {
      sorted.sort(
        (a, b) =>
          (b.searchVolume ?? b.autocompleteSignal ?? 0) -
          (a.searchVolume ?? a.autocompleteSignal ?? 0),
      );
    } else {
      sorted.sort((a, b) => b.opportunity.total - a.opportunity.total);
    }
    return sorted;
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
    sortBy,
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

  const handleLiveSerpKdCheck = async (targetRow: KeywordSuggestionRow, useManual = false) => {
    const manualUrls = useManual
      ? serpManualUrls
          .split(/\r?\n/)
          .map((u) => u.trim())
          .filter(Boolean)
          .slice(0, 10)
      : undefined;

    if (useManual && (!manualUrls || manualUrls.length === 0)) {
      setError('Paste at least 1 top ranking URL from Google to compute live SERP KD.');
      return;
    }

    setSerpLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/serp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: targetRow.keyword,
          country,
          language: targetRow.language,
          device: 'desktop',
          searchEngine: activeMarket.searchEngine,
          manualUrls,
        }),
      });
      const data = (await res.json()) as SerpApiResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Live SERP KD check failed (HTTP ${res.status})`);
        return;
      }
      setSerpCheckResult(data);

      if (data.serpDifficultySummary) {
        const verifiedKd = data.serpDifficultySummary.serpKd;
        const verifiedDiff = estimatePreliminaryDifficulty(targetRow.keyword, verifiedKd, {
          countryCode: country,
        });
        const nextOpp = calculateOpportunityScore({
          keyword: targetRow.keyword,
          searchVolume: targetRow.searchVolume,
          autocompleteSignalScore: targetRow.autocompleteSignal,
          cpc: targetRow.cpc,
          currency: targetRow.currency,
          countryCode: country,
          seoDifficulty: verifiedDiff.difficulty,
          isDifficultyPreliminary: false,
          commercialIntentScore: targetRow.commercialIntentScore,
          intent: targetRow.intent,
          hasSerpData: true,
          serpWeakSpotsCount: data.serpDifficultySummary.weakSpotsCount,
        });

        const updatedRow: KeywordSuggestionRow = {
          ...targetRow,
          seoDifficulty: verifiedDiff.difficulty,
          difficultyLabel: verifiedDiff.label,
          difficultyFactors: [
            {
              name: 'Live SERP Top-10 Analysis',
              impact: verifiedDiff.difficulty >= 50 ? 'increases_kd' : 'lowers_kd',
              delta: verifiedDiff.difficulty - 50,
              explanation: data.serpDifficultySummary.verdict,
            },
            ...targetRow.difficultyFactors,
          ],
          isDifficultyPreliminary: false,
          opportunity: nextOpp,
          confidence: targetRow.searchVolume !== null ? 'high' : 'medium',
        };

        setSelectedRow(updatedRow);
        setRows((prev) =>
          prev.map((r) => (r.keyword === targetRow.keyword ? updatedRow : r)),
        );
      }
    } catch {
      setError('Network error while inspecting live SERP competition.');
    } finally {
      setSerpLoading(false);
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
    void runSearch(seed, country, currency, language, 'standard', false);
  };

  const toolBlueprint = useMemo(
    () =>
      selectedRow
        ? buildToolWebsiteBlueprint(
            selectedRow.keyword,
            selectedRow.monetizationNiche,
            selectedRow.intent,
          )
        : null,
    [selectedRow],
  );

  const googleTrendsUrl = selectedRow
    ? `https://trends.google.com/trends/explore?geo=${encodeURIComponent(country)}&q=${encodeURIComponent(selectedRow.keyword)}`
    : '#';

  const googleSerpUrl = selectedRow
    ? `https://www.${activeMarket.searchEngine}/search?q=${encodeURIComponent(selectedRow.keyword)}&gl=${encodeURIComponent(country.toLowerCase())}&hl=${encodeURIComponent(selectedRow.language)}`
    : '#';

  return (
    <div className="space-y-6">
      {/* Search & Configuration Panel */}
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="relative lg:col-span-4">
              <Search className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder={
                  presetMode === 'high-cpc'
                    ? 'e.g. jpg converter, car insurance, cloud crm'
                    : 'Enter keyword (e.g. jpg converter, pdf to word, ai tools)'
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
                    {m.countryName} ({m.countryCode}) · {m.currency} ({m.currencySymbol.trim()})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Keyword language"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs font-medium text-[var(--text-primary)]"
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

            <div className="lg:col-span-1">
              <select
                value={searchEngine}
                onChange={(e) => setSearchEngine(e.target.value)}
                aria-label="Search suggestion engine"
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="all">All</option>
                <option value="google-only">Google</option>
                <option value="bing.com">Bing</option>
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
                <span>Deep prefix mining (more long-tails)</span>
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
                ? [
                    'jpg converter',
                    'term life insurance india',
                    'b2b crm software',
                    'gst calculator online',
                  ]
                : [
                    'jpg converter',
                    'pdf to word',
                    'ai tools',
                    'gst calculator',
                  ]
              ).map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setSeed(example);
                    void runSearch(example, country, currency, language, 'standard', false);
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
          <div className="mt-4 flex items-center gap-2 rounded-xl badge-danger px-4 py-3 text-xs font-medium">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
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
                Localized Niche CPC &amp; RPM Estimates ({activeMarket.countryName} · {currency})
              </p>
              <p className="mt-1">
                Indicative CPC ranges &amp; AdSense RPM tiers are calibrated for{' '}
                <strong>{activeMarket.countryName} ({currency})</strong> across 16+ industry verticals
                (including Online Tools &amp; File Converters). Connect a Keyword API in{' '}
                <a href="/settings" className="underline font-semibold">API Settings</a> or import CSV
                for exact live Google Ads bids.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Quick Discovery Presets (available across Research, KD Finder, High CPC) */}
      <section className="workspace-surface rounded-2xl p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <Filter className="h-4 w-4 text-accent" />
            <span>Intent &amp; Competition Presets</span>
          </div>
          {rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">Mine more results:</span>
              {(
                [
                  ['alpha_am', '+ A–M'],
                  ['alpha_nz', '+ N–Z'],
                  ['tools_questions', '+ Tools & Questions'],
                ] as [ExpansionBatch, string][]
              ).map(([batchId, label]) => {
                const done = completedBatches.has(batchId);
                const busy = expandingBatch === batchId;
                return (
                  <button
                    key={batchId}
                    type="button"
                    disabled={loading || expandingBatch !== null || done}
                    onClick={() =>
                      void runSearch(seed, country, currency, language, batchId, true)
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      done
                        ? 'badge-success opacity-75'
                        : 'btn-secondary'
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : done ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Plus className="h-3 w-3" />
                    )}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            ['all', 'All Keywords'],
            ['use_tool', 'Use / Tool (-use · Tool Website)'],
            ['very_easy', 'Very Easy (KD ≤24)'],
            ['easy', 'Easy (KD ≤44)'],
            ['medium', 'Medium (KD ≤69)'],
            ['low_comp_tool', 'Low KD + Tool/Use'],
            ['high_commercial', 'High Commercial / CPC'],
            ['questions', 'Question Keywords'],
            ['long_tail', 'Long-Tail (4+ words)'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyDifficultyPreset(id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                quickDiffPreset === id
                  ? 'badge-accent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Provider Honesty Banner */}
      {responseMeta && (
        <div className="workspace-surface rounded-2xl p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>{responseMeta.providerStatusMessage}</span>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <span className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold badge-accent">
                {responseMeta.country} · {responseMeta.language.toUpperCase()} · {responseMeta.currency}
              </span>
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
              <span>Filter &amp; Sort ({filteredRows.length} of {rows.length} keywords)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort results by"
                className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="opportunity">Sort: Opportunity Score</option>
                <option value="demand">Sort: Demand / Search Signal</option>
                <option value="cpc">Sort: Highest Est. CPC</option>
                <option value="kd_asc">Sort: Lowest KD (Easiest)</option>
              </select>
              <ExportActions
                filePrefix={`keywords-${seed || 'research'}-${country}`}
                jsonPayload={filteredRows}
                csvHeaders={[
                  'Keyword',
                  'Country',
                  'Language',
                  'Exact Volume',
                  'Est. Demand Tier',
                  'Est. Volume Range',
                  'Autocomplete Signal',
                  `CPC (${currency})`,
                  'RPM Tier',
                  'SEO Difficulty (KD)',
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
                  country,
                  r.language,
                  r.searchVolume ?? 'API/CSV needed',
                  r.estimatedDemandTier,
                  r.estimatedVolumeRange,
                  r.autocompleteSignal ?? '',
                  r.cpc ?? '',
                  r.rpmTier,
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
              aria-label="Filter by search intent"
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Intents</option>
              <option value="Use / Tool">Use / Tool (-use)</option>
              <option value="Informational">Informational</option>
              <option value="Commercial">Commercial</option>
              <option value="Transactional">Transactional</option>
              <option value="Navigational">Navigational</option>
            </select>
            <select
              value={wordCountFilter}
              onChange={(e) => setWordCountFilter(e.target.value)}
              aria-label="Filter by word count"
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
                  <div>Demand: <strong>{item.searchVolume !== null ? item.searchVolume.toLocaleString() : item.estimatedVolumeRange}</strong></div>
                  <div>Difficulty: <strong className="font-mono">{item.seoDifficulty}/100</strong> ({item.difficultyLabel})</div>
                  <div>Intent: <strong>{item.intent}</strong></div>
                  <div>Est. CPC: <strong className="font-mono">{item.cpc !== null ? `${item.currency} ${item.cpc}` : '—'}</strong></div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Keywords Table + 3-Tab Inspector Panel */}
      {rows.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <section className="workspace-surface rounded-2xl p-4 sm:p-5 xl:col-span-2">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3 font-semibold">Keyword</th>
                    <th className="py-2.5 pr-3 font-semibold">Volume / Est. Demand</th>
                    <th className="py-2.5 pr-3 font-semibold">CPC ({currency})</th>
                    <th className="py-2.5 pr-3 font-semibold">KD (Diff.)</th>
                    <th className="py-2.5 pr-3 font-semibold">Intent</th>
                    <th className="py-2.5 pr-3 font-semibold">Opp.</th>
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
                        onClick={() => {
                          setSelectedRow(row);
                          setSerpCheckResult(null);
                          if (row.intent === 'Use / Tool' && inspectorTab === 'opportunity') {
                            // Keep user tab or let them see Tool Blueprint button clearly
                          }
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {row.keyword}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                            <span>{row.wordCount}w</span>
                            <span>·</span>
                            <span className="uppercase">{row.language}</span>
                            <span>·</span>
                            <span>{row.monetizationNiche}</span>
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-mono">
                          {row.searchVolume !== null ? (
                            <div>
                              <span className="font-semibold text-success">
                                {row.searchVolume.toLocaleString()} /mo
                              </span>
                              <span className="block text-[10px] text-[var(--text-muted)]">
                                Verified / CSV
                              </span>
                            </div>
                          ) : (
                            <div>
                              <span
                                className={`font-semibold ${
                                  row.estimatedDemandTier === 'Very High'
                                    ? 'text-success'
                                    : row.estimatedDemandTier === 'High'
                                      ? 'text-accent'
                                      : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {row.estimatedDemandTier}
                              </span>
                              <span className="block text-[10px] text-[var(--text-secondary)]">
                                {row.estimatedVolumeRange}
                              </span>
                              {row.autocompleteSignal !== null && (
                                <span className="block text-[10px] text-[var(--text-muted)]">
                                  Signal {row.autocompleteSignal}/100
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono">
                          {row.cpc !== null ? (
                            <div>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {row.currency} {row.cpc.toFixed(row.currency === 'JPY' || row.currency === 'KRW' || row.currency === 'IDR' || row.currency === 'VND' ? 0 : 2)}
                              </span>
                              {row.cpcRange && (
                                <span className="block text-[10px] text-[var(--text-muted)]">
                                  {row.cpcRange[0]}–{row.cpcRange[1]} · {row.rpmTier}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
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
                          <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">
                            {row.isDifficultyPreliminary ? 'Est. KD' : 'SERP Verified'}
                          </span>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              row.intent === 'Use / Tool'
                                ? 'badge-info'
                                : row.intent === 'Transactional'
                                  ? 'badge-success'
                                  : row.intent === 'Commercial'
                                    ? 'badge-accent'
                                    : 'badge-neutral'
                            }`}
                          >
                            {row.intent === 'Use / Tool' && <Hammer className="h-2.5 w-2.5" />}
                            {row.intent}
                          </span>
                          <span className="mt-0.5 block font-mono text-[10px] text-[var(--text-muted)]">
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
                                isCompared ? 'badge-accent' : 'btn-secondary'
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

          {/* 3-Tab Explainable Inspector: Opportunity & Volume | KD & Live SERP | Tool Website Guide */}
          <aside className="workspace-surface rounded-2xl p-5">
            {selectedRow ? (
              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-accent">
                      <Sparkles className="h-3 w-3" />
                      Keyword Inspector
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {country} · {selectedRow.language.toUpperCase()}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-[var(--text-primary)]">
                    {selectedRow.keyword}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Intent: <strong className="text-[var(--text-primary)]">{selectedRow.intent}</strong> ·
                    Opp <strong className="font-mono text-accent">{selectedRow.opportunity.total}/100</strong> ·
                    KD <strong className="font-mono">{selectedRow.seoDifficulty}/100</strong>
                  </p>
                </div>

                {/* Tab Switcher */}
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setInspectorTab('opportunity')}
                    className={`rounded-lg px-2 py-1.5 transition-colors ${
                      inspectorTab === 'opportunity'
                        ? 'bg-[var(--bg-surface)] text-accent shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Demand &amp; Opp
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectorTab('kd')}
                    className={`rounded-lg px-2 py-1.5 transition-colors ${
                      inspectorTab === 'kd'
                        ? 'bg-[var(--bg-surface)] text-accent shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    KD &amp; SERP
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectorTab('tool_guide')}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                      inspectorTab === 'tool_guide'
                        ? 'bg-[var(--bg-surface)] text-accent shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Hammer className="h-3 w-3" />
                    <span>Tool Guide</span>
                  </button>
                </div>

                {inspectorTab === 'opportunity' && (
                  <div className="space-y-3">
                    <div className="workspace-elevated rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">
                          Search Volume / Demand ({country})
                        </span>
                        <span className="font-mono font-bold text-accent">
                          {selectedRow.searchVolume !== null
                            ? `${selectedRow.searchVolume.toLocaleString()} /mo`
                            : selectedRow.estimatedVolumeRange}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {selectedRow.volumeNote}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <a
                          href={googleTrendsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px]"
                        >
                          <span>Google Trends ({country})</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href={googleSerpUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px]"
                        >
                          <span>Google ({country})</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>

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

                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Monetization &amp; CPC Fit ({selectedRow.rpmTier} RPM)
                      </p>
                      <p className="mt-1">
                        Niche: <strong>{selectedRow.monetizationNiche}</strong> · Models:{' '}
                        {selectedRow.monetizationModels.join(', ')}
                      </p>
                      <p className="mt-1">{selectedRow.cpcNote}</p>
                    </div>
                  </div>
                )}

                {inspectorTab === 'kd' && (
                  <div className="space-y-3">
                    <div className="workspace-elevated rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">
                          Keyword Difficulty ({country})
                        </span>
                        <span className="font-mono font-bold text-accent">
                          {selectedRow.seoDifficulty}/100 · {selectedRow.difficultyLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        {selectedRow.isDifficultyPreliminary
                          ? 'Preliminary structural KD estimate. Run a Live SERP check below to verify against actual ranking competitors.'
                          : 'Verified against live/inspected SERP competitor pages.'}
                      </p>
                    </div>

                    {selectedRow.difficultyFactors.map((df) => (
                      <div key={df.name} className="workspace-elevated rounded-xl p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--text-primary)]">{df.name}</span>
                          <span
                            className={`font-mono text-[11px] font-bold ${
                              df.impact === 'increases_kd'
                                ? 'text-danger'
                                : df.impact === 'lowers_kd'
                                  ? 'text-success'
                                  : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {df.delta > 0 ? `+${df.delta} KD` : df.delta < 0 ? `${df.delta} KD` : 'Neutral'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {df.explanation}
                        </p>
                      </div>
                    ))}

                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Check Live SERP Competition ({country})
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={serpLoading}
                          onClick={() => void handleLiveSerpKdCheck(selectedRow, false)}
                          className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[11px]"
                        >
                          {serpLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                          <span>Check via SERP API</span>
                        </button>
                        <a
                          href={googleSerpUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px]"
                        >
                          <span>Open {activeMarket.searchEngine}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <textarea
                        rows={2}
                        value={serpManualUrls}
                        onChange={(e) => setSerpManualUrls(e.target.value)}
                        placeholder="Or paste top 3-10 ranking URLs from Google (1 per line) to verify real KD..."
                        className="mt-2.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2 font-mono text-[11px] text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        disabled={serpLoading || !serpManualUrls.trim()}
                        onClick={() => void handleLiveSerpKdCheck(selectedRow, true)}
                        className="btn-secondary mt-1.5 inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[11px]"
                      >
                        Inspect Pasted URLs &amp; Compute Real KD
                      </button>

                      {serpCheckResult && (
                        <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[11px]">
                          <p className="font-semibold text-[var(--text-primary)]">
                            {serpCheckResult.serpDifficultySummary
                              ? `SERP KD: ${serpCheckResult.serpDifficultySummary.serpKd}/100 (${serpCheckResult.serpDifficultySummary.label})`
                              : 'SERP API Status'}
                          </p>
                          <p className="mt-1 text-[var(--text-secondary)]">
                            {serpCheckResult.serpDifficultySummary?.verdict ??
                              serpCheckResult.statusMessage}
                          </p>
                          {serpCheckResult.results.length > 0 && (
                            <ul className="mt-2 space-y-1 text-[10px] text-[var(--text-muted)]">
                              {serpCheckResult.results.slice(0, 5).map((r) => (
                                <li key={r.url} className="truncate font-mono">
                                  #{r.position} {r.domain} ({r.pageType}
                                  {r.wordCount ? ` · ${r.wordCount}w` : ''})
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {inspectorTab === 'tool_guide' && toolBlueprint && (
                  <div className="space-y-3 text-xs">
                    <div className="workspace-elevated rounded-xl p-3">
                      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold badge-info">
                        <Hammer className="h-3 w-3" />
                        {toolBlueprint.archetype}
                      </span>
                      <p className="mt-2 font-semibold text-[var(--text-primary)]">
                        URL Slug: <code className="font-mono text-accent">{toolBlueprint.suggestedSlug}</code>
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                        Title: {toolBlueprint.recommendedTitle}
                      </p>
                    </div>

                    <div className="workspace-elevated rounded-xl p-3">
                      <p className="font-semibold text-[var(--text-primary)]">
                        1. Core Features to Build
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {toolBlueprint.coreFeatures.map((feat) => (
                          <li key={feat}>{feat}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="workspace-elevated rounded-xl p-3">
                      <p className="font-semibold text-[var(--text-primary)]">
                        2. Recommended Low-Cost Tech Stack
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {toolBlueprint.recommendedStack}
                      </p>
                    </div>

                    <div className="workspace-elevated rounded-xl p-3">
                      <p className="font-semibold text-[var(--text-primary)]">
                        3. SEO &amp; Ranking Structure
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {toolBlueprint.seoStructure.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="workspace-elevated rounded-xl p-3">
                      <p className="font-semibold text-[var(--text-primary)]">
                        4. Monetization Plan
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {toolBlueprint.monetizationStrategy.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={`/serp?q=${encodeURIComponent(selectedRow.keyword)}&country=${encodeURIComponent(country)}`}
                    className="btn-primary inline-flex h-9 items-center justify-center rounded-lg px-3 text-xs"
                  >
                    Full SERP Page →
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
                Select any keyword row to inspect Demand, Opportunity Score, KD Breakdown, or how to build a Tool Website for it.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
