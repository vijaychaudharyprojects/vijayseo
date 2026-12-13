import { useEffect, useState, type SubmitEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  FolderPlus,
  Globe,
  Info,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import type { DomainAnalysisResponse } from '../../pages/api/tools/domain';
import { ExportActions } from '../ui/ExportActions';
import { ProvenanceBadge } from '../ui/ProvenanceBadge';

export function DomainAnalyzerView({
  initialQuery,
}: {
  initialQuery: string;
}) {
  const [target, setTarget] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DomainAnalysisResponse | null>(null);
  const [savingProject, setSavingProject] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const runAnalysis = async (queryValue: string, refresh = false) => {
    const clean = queryValue.trim();
    if (!clean) {
      setError('Please enter a domain name or full website URL (e.g. toolscluster.in).');
      return;
    }
    setLoading(true);
    setError(null);
    setSaveMessage(null);

    try {
      const res = await fetch('/api/tools/domain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: clean, refresh }),
      });
      const data = (await res.json()) as DomainAnalysisResponse & { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Analysis failed (HTTP ${res.status})`);
        setResult(null);
        return;
      }
      setResult(data);
    } catch {
      setError('Network error while analyzing domain.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void runAnalysis(initialQuery);
    }
  }, [initialQuery]);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runAnalysis(target);
  };

  const handleSaveProject = async () => {
    if (!result) return;
    setSavingProject(true);
    setSaveMessage(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          name: result.hostname,
          domain: result.hostname,
          notes: `HTTP ${result.website.httpStatus} · Age ${result.rdap.age?.formatted ?? 'N/A'}`,
        }),
      });
      if (res.ok) {
        setSaveMessage(`Saved "${result.hostname}" to Projects.`);
      } else {
        setSaveMessage('Could not save project.');
      }
    } catch {
      setSaveMessage('Failed to save project.');
    } finally {
      setSavingProject(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search Bar */}
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="Enter domain or URL (e.g. toolscluster.in, cloudflare.com)"
              aria-label="Domain or Website URL"
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-3.5 pl-10 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>{loading ? 'Analyzing...' : 'Analyze Domain'}</span>
            </button>
            {result && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAnalysis(target, true)}
                title="Bypass cache and run fresh lookup"
                className="btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs"
              >
                <RefreshCw className="h-4 w-4" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl badge-danger px-4 py-3 text-xs font-medium"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Empty State */}
      {!result && !loading && !error && (
        <section className="workspace-surface rounded-2xl p-8 text-center">
          <Globe className="mx-auto h-10 w-10 text-accent" />
          <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
            Inspect Any Public Domain or URL
          </h2>
          <p className="mx-auto mt-1.5 max-w-xl text-xs leading-relaxed text-[var(--text-secondary)]">
            Enter a website URL to inspect live RDAP registration age, DNS records (A, AAAA, MX,
            NS, TXT, DMARC), HTTP status, redirect hops, SSL, meta tags, robots.txt, sitemap.xml,
            and detected technologies.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {['toolscluster.in', 'astro.build', 'cloudflare.com'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setTarget(sample);
                  void runAnalysis(sample);
                }}
                className="btn-secondary rounded-lg px-3 py-1.5 font-mono text-xs"
              >
                Try {sample}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Loading State */}
      {loading && (
        <section className="workspace-surface rounded-2xl p-8 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-accent" />
          <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
            Querying RDAP, DNS-over-HTTPS, HTTP headers &amp; HTML metadata...
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            All requests pass SSRF validation and stream within strict size &amp; timeout budgets.
          </p>
        </section>
      )}

      {/* Results */}
      {result && !loading && (
        <div className="space-y-6">
          {/* Header Actions Bar */}
          <div className="workspace-surface flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-base font-bold text-[var(--text-primary)]">
                  {result.hostname}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    result.website.httpStatus >= 200 && result.website.httpStatus < 300
                      ? 'badge-success'
                      : result.website.httpStatus >= 300 && result.website.httpStatus < 400
                        ? 'badge-warning'
                        : 'badge-danger'
                  }`}
                >
                  HTTP {result.website.httpStatus || 'ERR'}
                </span>
                {result.cached && (
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-medium badge-info">
                    KV Cached
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                <a
                  href={result.website.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-accent hover:underline"
                >
                  {result.website.finalUrl}
                  <ExternalLink className="h-3 w-3" />
                </a>
                <span>Response: {result.website.responseTimeMs}ms</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveProject()}
                disabled={savingProject}
                className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs"
              >
                <FolderPlus className="h-3.5 w-3.5 text-accent" />
                <span>{savingProject ? 'Saving...' : 'Save to Projects'}</span>
              </button>
              <ExportActions
                filePrefix={`domain-${result.hostname}`}
                jsonPayload={result}
                csvHeaders={['Metric', 'Value', 'Source']}
                csvRows={[
                  ['Domain', result.hostname, 'Input'],
                  ['Final URL', result.website.finalUrl, 'HTTP Inspector'],
                  ['HTTP Status', result.website.httpStatus, 'HTTP Inspector'],
                  ['Response Time (ms)', result.website.responseTimeMs, 'HTTP Inspector'],
                  ['Domain Age', result.rdap.age?.formatted ?? 'Unavailable', result.rdap.provenance.source],
                  ['Created Date', result.rdap.creationDate ?? 'Unavailable', result.rdap.provenance.source],
                  ['Expiry Date', result.rdap.expirationDate ?? 'Unavailable', result.rdap.provenance.source],
                  ['Registrar', result.rdap.registrar ?? 'Unavailable', result.rdap.provenance.source],
                  ['Title', result.website.title ?? '', 'HTML'],
                  ['Meta Description', result.website.metaDescription ?? '', 'HTML'],
                  ['Detected Tech', result.technologies.detected.map((t) => t.name).join('; '), 'Tech Detector'],
                ]}
                copyText={`${result.hostname} | Age: ${result.rdap.age?.formatted ?? 'Unavailable'} | HTTP ${result.website.httpStatus} | Title: ${result.website.title ?? 'None'}`}
              />
            </div>
          </div>

          {saveMessage && (
            <div className="rounded-xl badge-success px-4 py-2 text-xs font-medium">
              {saveMessage}
            </div>
          )}

          {/* Top KPI Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="workspace-surface rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Domain Registration Age</span>
                <Clock className="h-4 w-4 text-accent" />
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold text-[var(--text-primary)]">
                {result.rdap.age ? result.rdap.age.formatted : 'Unavailable'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {result.rdap.creationDate
                  ? `Created ${result.rdap.creationDate.slice(0, 10)}`
                  : result.rdap.provenance.note ?? 'RDAP creation omitted'}
              </p>
            </div>

            <div className="workspace-surface rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>SSL &amp; Redirects</span>
                <ShieldCheck className="h-4 w-4 text-success" />
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold text-[var(--text-primary)]">
                {result.website.httpsEnabled ? 'HTTPS Active' : 'HTTP Only'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {result.website.redirectChain.length} redirect hop(s) ·{' '}
                {result.website.responseTimeMs}ms latency
              </p>
            </div>

            <div className="workspace-surface rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Detected Technologies</span>
                <Cpu className="h-4 w-4 text-info" />
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold text-[var(--text-primary)]">
                {result.technologies.detected.length} Confirmed
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                + {result.technologies.possible.length} possible heuristic signal(s)
              </p>
            </div>

            <div className="workspace-surface rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Crawl &amp; Index Signals</span>
                <Server className="h-4 w-4 text-accent" />
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold text-[var(--text-primary)]">
                {result.website.sitemapXml.found
                  ? `${result.website.sitemapXml.urlCount} Sitemap URLs`
                  : 'No Sitemap Found'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                robots.txt: {result.website.robotsTxt.found ? 'Found' : 'Missing'} ·{' '}
                {result.website.wordCount} words on page
              </p>
            </div>
          </div>

          {/* Section A & D: Domain Info + Website Details */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Domain Registration Info */}
            <section className="workspace-surface rounded-2xl p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  A. Domain Registration (RDAP)
                </h2>
                <ProvenanceBadge
                  origin={result.rdap.provenance.origin}
                  confidence={result.rdap.provenance.confidence}
                  source={result.rdap.provenance.source}
                />
              </div>

              <dl className="divide-y divide-[var(--border-subtle)] text-xs">
                {[
                  ['Apex Domain', result.rdap.apexDomain],
                  ['TLD', `.${result.rdap.tld}`],
                  ['Registrar', result.rdap.registrar ?? 'Unavailable / Redacted'],
                  ['Creation Date', result.rdap.creationDate?.slice(0, 10) ?? 'Unavailable'],
                  ['Expiration Date', result.rdap.expirationDate?.slice(0, 10) ?? 'Unavailable'],
                  ['Last Updated', result.rdap.lastUpdatedDate?.slice(0, 10) ?? 'Unavailable'],
                  ['Domain Age', result.rdap.age ? `${result.rdap.age.formatted} (${result.rdap.age.totalDays} days)` : 'Unavailable'],
                  ['Nameservers', result.rdap.nameservers.join(', ') || result.dns.ns.join(', ') || 'Unavailable'],
                ].map(([label, val]) => (
                  <div key={label} className="flex justify-between gap-4 py-2">
                    <dt className="font-medium text-[var(--text-muted)]">{label}</dt>
                    <dd className="text-right font-mono text-[var(--text-primary)] break-all">
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>

              <p className="mt-3 rounded-lg badge-info px-3 py-2 text-[11px]">
                {result.rdap.distinctionNote}
              </p>
            </section>

            {/* Website Metadata & Technical Signals */}
            <section className="workspace-surface rounded-2xl p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  D. Website Details &amp; On-Page Signals
                </h2>
                <ProvenanceBadge
                  origin={result.website.provenance.origin}
                  confidence={result.website.provenance.confidence}
                  source={result.website.provenance.source}
                />
              </div>

              {result.website.error ? (
                <div className="rounded-xl badge-danger p-4 text-xs">
                  {result.website.error}
                </div>
              ) : (
                <dl className="divide-y divide-[var(--border-subtle)] text-xs">
                  {[
                    ['Title Tag', result.website.title ?? 'Missing'],
                    ['Meta Description', result.website.metaDescription ?? 'Missing'],
                    ['Language', result.website.language ?? 'Not specified'],
                    ['Canonical URL', result.website.canonicalUrl ?? 'None detected'],
                    ['Robots Meta', result.website.robotsMeta ?? 'Default (Index, Follow)'],
                    ['Mobile Viewport', result.website.viewport ?? 'Missing viewport tag'],
                    ['H1 Headings', result.website.headings.h1.join(' | ') || 'None found'],
                    ['Structured Data', result.website.structuredDataTypes.join(', ') || 'None detected'],
                    ['Links (Int / Ext)', `${result.website.links.internalCount} internal · ${result.website.links.externalCount} external`],
                    ['Images Alt Check', `${result.website.images.total} total · ${result.website.images.missingAlt} missing alt`],
                  ].map(([label, val]) => (
                    <div key={label} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:justify-between sm:gap-4">
                      <dt className="shrink-0 font-medium text-[var(--text-muted)]">{label}</dt>
                      <dd className="text-left text-[var(--text-primary)] sm:text-right break-words">
                        {val}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          </div>

          {/* Section B & C: Traffic/Provider Honesty + Tech Stack */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Website Traffic & Backlinks Honesty Panel */}
            <section className="workspace-surface rounded-2xl p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  B. Traffic &amp; Off-Page Intelligence
                </h2>
                <ProvenanceBadge origin="unavailable" confidence="insufficient" />
              </div>
              <div className="rounded-xl badge-warning p-4 text-xs leading-relaxed">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">{result.trafficSummary.message}</p>
                    <p className="mt-1">
                      VijaySEO never invents monthly visits, organic keywords, or backlink counts
                      from public HTML alone. Connect a Traffic/Backlink API or Google Search
                      Console in <a href="/settings" className="underline font-semibold">API Settings</a>, or use{' '}
                      <a href={`/traffic?q=${encodeURIComponent(result.hostname)}`} className="underline font-semibold">
                        Traffic Checker
                      </a>
                      .
                    </p>
                  </div>
                </div>
              </div>

              {/* Redirect Chain */}
              {result.website.redirectChain.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                    Redirect Chain ({result.website.redirectChain.length} hops)
                  </h3>
                  <ul className="mt-2 space-y-1.5 font-mono text-[11px]">
                    {result.website.redirectChain.map((hop, idx) => (
                      <li
                        key={`${hop.url}-${idx}`}
                        className="rounded-lg workspace-elevated px-3 py-1.5 text-[var(--text-secondary)]"
                      >
                        [{hop.status}] {hop.url} → {hop.location}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Technology Detection */}
            <section className="workspace-surface rounded-2xl p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  C. Technology Stack Fingerprints
                </h2>
                <a href={`/tech-stack?q=${encodeURIComponent(result.targetUrl)}`} className="text-xs font-semibold text-accent hover:underline">
                  Full Tech Report →
                </a>
              </div>

              {result.technologies.detected.length === 0 &&
              result.technologies.possible.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No recognizable CMS, framework, CDN, or analytics signatures detected.
                </p>
              ) : (
                <div className="space-y-4">
                  {result.technologies.detected.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-xs font-semibold text-success">
                        Detected Technologies (Concrete Evidence)
                      </h3>
                      <div className="space-y-1.5">
                        {result.technologies.detected.map((tech) => (
                          <div
                            key={tech.name}
                            className="flex flex-col gap-0.5 rounded-lg workspace-elevated px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                              <span className="font-semibold text-[var(--text-primary)]">
                                {tech.name}
                              </span>
                              <span className="rounded px-1.5 py-0.5 text-[10px] badge-neutral">
                                {tech.category}
                              </span>
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {tech.evidence}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {result.technologies.possible.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-xs font-semibold text-warning">
                        Possible Technologies (Heuristic Signals)
                      </h3>
                      <div className="space-y-1.5">
                        {result.technologies.possible.map((tech) => (
                          <div
                            key={tech.name}
                            className="flex flex-col gap-0.5 rounded-lg workspace-elevated px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {tech.name}
                              </span>
                              <span className="rounded px-1.5 py-0.5 text-[10px] badge-warning">
                                Possible
                              </span>
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {tech.evidence}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* DNS Records Table */}
          <section className="workspace-surface rounded-2xl p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                DNS Records (DNS-over-HTTPS)
              </h2>
              <div className="flex flex-wrap gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${result.dns.hasSpf ? 'badge-success' : 'badge-warning'}`}>
                  SPF: {result.dns.hasSpf ? 'Configured' : 'Missing'}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${result.dns.hasDmarc ? 'badge-success' : 'badge-warning'}`}>
                  DMARC: {result.dns.hasDmarc ? 'Configured' : 'Missing'}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2 pr-4 font-semibold">Record Type</th>
                    <th className="py-2 font-semibold">Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
                  {[
                    ['A (IPv4)', result.dns.a],
                    ['AAAA (IPv6)', result.dns.aaaa],
                    ['CNAME', result.dns.cname],
                    ['NS', result.dns.ns],
                    ['MX', result.dns.mx.map((m) => `${m.priority} ${m.exchange}`)],
                    ['TXT', result.dns.txt],
                    ['DMARC', result.dns.dmarc],
                    ['SOA', result.dns.soa],
                  ].map(([type, values]) => (
                    <tr key={type as string}>
                      <td className="py-2.5 pr-4 font-semibold text-accent whitespace-nowrap">
                        {type as string}
                      </td>
                      <td className="py-2.5 text-[var(--text-primary)] break-all">
                        {(values as string[]).length > 0
                          ? (values as string[]).join(' | ')
                          : '—'}
                      </td>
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
