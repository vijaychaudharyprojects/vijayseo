import { useEffect, useState, type SubmitEvent } from 'react';
import {
  Bookmark,
  FolderKanban,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { ExportActions } from '../ui/ExportActions';

interface ProjectRow {
  id: string;
  name: string;
  domain: string;
  notes: string;
  keywords_count: number;
  last_audit_score: number | null;
  updated_at: string;
}

interface SavedKwRow {
  id: string;
  project_id: string | null;
  keyword: string;
  country: string;
  currency: string;
  search_volume: number | null;
  cpc: number | null;
  seo_difficulty: number | null;
  opportunity_score: number | null;
  intent: string | null;
  source: string;
  created_at: string;
}

export function ProjectsView() {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [savedKeywords, setSavedKeywords] = useState<SavedKwRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/projects');
      if (res.ok) {
        const data = (await res.json()) as {
          projects: ProjectRow[];
          savedKeywords: SavedKwRow[];
        };
        setProjects(data.projects ?? []);
        setSavedKeywords(data.savedKeywords ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreate = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim() || !domain.trim()) {
      setError('Enter both project name and target domain.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          name: name.trim(),
          domain: domain.trim(),
          notes: notes.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Failed to create project.');
        return;
      }
      setName('');
      setDomain('');
      setNotes('');
      await loadData();
    } finally {
      setCreating(false);
    }
  };

  const deleteProject = async (id: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id }),
    });
    await loadData();
  };

  const deleteSavedKeyword = async (id: string) => {
    await fetch('/api/keywords/saved', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id }),
    });
    await loadData();
  };

  return (
    <div className="space-y-6">
      {/* Create Project */}
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Create SEO Research Project (Cloudflare D1)
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Project name (e.g. ToolsCluster India)"
            aria-label="Project name"
            className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="Domain (e.g. toolscluster.in)"
            aria-label="Project domain"
            className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes / niche..."
            aria-label="Project notes"
            className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={creating}
            className="btn-primary inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-xs"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>Save Project</span>
          </button>
        </form>

        {error && (
          <div className="mt-3 rounded-xl badge-danger px-3 py-2 text-xs font-medium">
            {error}
          </div>
        )}
      </section>

      {/* Saved Projects List */}
      <section className="workspace-surface rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Saved Projects ({projects.length})
            </h2>
          </div>
        </div>

        {loading ? (
          <div className="py-6 text-center text-xs text-[var(--text-muted)]">Loading projects...</div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-center text-xs text-[var(--text-secondary)]">
            No projects saved yet. Create one above or click &ldquo;Save to Projects&rdquo; inside
            Domain Analyzer.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <div key={p.id} className="workspace-elevated flex flex-col justify-between rounded-xl p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{p.name}</h3>
                      <p className="font-mono text-xs text-accent">{p.domain}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteProject(p.id)}
                      aria-label={`Delete project ${p.name}`}
                      className="text-[var(--text-muted)] hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {p.notes && (
                    <p className="mt-2 text-xs text-[var(--text-secondary)]">{p.notes}</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                  <span className="text-[var(--text-muted)]">
                    Audit: {p.last_audit_score !== null ? `${p.last_audit_score}/100` : 'None'}
                  </span>
                  <div className="flex gap-2">
                    <a href={`/domain?q=${encodeURIComponent(p.domain)}`} className="font-semibold text-accent hover:underline">
                      Analyze
                    </a>
                    <a href={`/audit?q=${encodeURIComponent(`https://${p.domain}`)}`} className="font-semibold text-success hover:underline">
                      Audit
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Saved Keywords */}
      <section className="workspace-surface rounded-2xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Saved Keywords ({savedKeywords.length})
            </h2>
          </div>
          {savedKeywords.length > 0 && (
            <ExportActions
              filePrefix="saved-keywords"
              jsonPayload={savedKeywords}
              csvHeaders={['Keyword', 'Country', 'Volume', 'CPC', 'Currency', 'Difficulty', 'Opportunity', 'Intent', 'Source']}
              csvRows={savedKeywords.map((k) => [
                k.keyword,
                k.country,
                k.search_volume ?? '',
                k.cpc ?? '',
                k.currency,
                k.seo_difficulty ?? '',
                k.opportunity_score ?? '',
                k.intent ?? '',
                k.source,
              ])}
            />
          )}
        </div>

        {savedKeywords.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-center text-xs text-[var(--text-secondary)]">
            No saved keywords yet. Save rows directly from Keyword Research, Difficulty Finder, or
            High CPC Finder.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Keyword</th>
                  <th className="py-2 pr-3 font-semibold">Market</th>
                  <th className="py-2 pr-3 font-semibold">Volume</th>
                  <th className="py-2 pr-3 font-semibold">Difficulty</th>
                  <th className="py-2 pr-3 font-semibold">Opportunity</th>
                  <th className="py-2 pr-3 font-semibold">Source</th>
                  <th className="py-2 text-right font-semibold">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {savedKeywords.map((kw) => (
                  <tr key={kw.id}>
                    <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">{kw.keyword}</td>
                    <td className="py-2.5 pr-3 font-mono">{kw.country} / {kw.currency}</td>
                    <td className="py-2.5 pr-3 font-mono">{kw.search_volume ?? '—'}</td>
                    <td className="py-2.5 pr-3 font-mono">{kw.seo_difficulty ?? '—'}</td>
                    <td className="py-2.5 pr-3 font-mono text-accent">{kw.opportunity_score ?? '—'}/100</td>
                    <td className="py-2.5 pr-3 text-[11px] text-[var(--text-muted)]">{kw.source}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void deleteSavedKeyword(kw.id)}
                        aria-label={`Delete keyword ${kw.keyword}`}
                        className="text-[var(--text-muted)] hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
