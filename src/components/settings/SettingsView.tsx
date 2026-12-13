import { useEffect, useState, type SubmitEvent } from 'react';
import {
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import {
  DEFAULT_WORKSPACE_PREFERENCES,
  MARKET_PRESETS,
} from '../../lib/config/defaults';
import type { StoredProviderConfig } from '../../lib/providers/config-store';
import type {
  DashboardSummary,
  ThemeMode,
  WorkspacePreferences,
} from '../../lib/types/seo';

const STORAGE_KEYS = {
  theme: 'vijayseo:theme',
  preferences: 'vijayseo:preferences',
} as const;

export function SettingsView({
  initialSummary,
}: {
  initialSummary: DashboardSummary;
}) {
  const [summary, setSummary] = useState<DashboardSummary>(initialSummary);
  const [prefs, setPrefs] = useState<WorkspacePreferences>(
    DEFAULT_WORKSPACE_PREFERENCES,
  );
  const [cacheTtlSeconds, setCacheTtlSeconds] = useState(3600);
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [providerConfigs, setProviderConfigs] = useState<StoredProviderConfig[]>([]);
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [endpointInput, setEndpointInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [authEnabled, setAuthEnabled] = useState(initialSummary.bindings.authProtected);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadSettingsState = async () => {
    setRefreshing(true);
    try {
      const [sumRes, setRes] = await Promise.all([
        fetch('/api/dashboard/summary'),
        fetch('/api/settings'),
      ]);
      if (sumRes.ok) {
        setSummary((await sumRes.json()) as DashboardSummary);
      }
      if (setRes.ok) {
        const s = (await setRes.json()) as {
          workspace?: {
            cacheTtlSeconds?: number;
            defaultExportFormat?: 'csv' | 'json';
          };
          providers?: StoredProviderConfig[];
          auth?: { enabled: boolean };
        };
        if (s.workspace?.cacheTtlSeconds) setCacheTtlSeconds(s.workspace.cacheTtlSeconds);
        if (s.workspace?.defaultExportFormat) setExportFormat(s.workspace.defaultExportFormat);
        if (s.providers) setProviderConfigs(s.providers);
        if (s.auth) setAuthEnabled(s.auth.enabled);
      }
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    try {
      const storedTheme = localStorage.getItem(STORAGE_KEYS.theme);
      const storedPrefs = localStorage.getItem(STORAGE_KEYS.preferences);
      const next: WorkspacePreferences = { ...DEFAULT_WORKSPACE_PREFERENCES };
      if (storedPrefs) {
        Object.assign(next, JSON.parse(storedPrefs));
      }
      if (storedTheme === 'light' || storedTheme === 'dark') {
        next.theme = storedTheme;
      }
      setPrefs(next);
    } catch {
      // Ignore storage errors
    }
    void loadSettingsState();
  }, []);

  const flashNotice = (msg: string) => {
    setErrorNotice(null);
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const persistWorkspace = async (
    updated: WorkspacePreferences,
    ttl = cacheTtlSeconds,
    fmt = exportFormat,
    notice = 'Workspace settings saved.',
  ) => {
    setPrefs(updated);
    document.documentElement.dataset.theme = updated.theme;
    try {
      localStorage.setItem(STORAGE_KEYS.theme, updated.theme);
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(updated));
      window.dispatchEvent(
        new CustomEvent('vijayseo:preferences', { detail: updated }),
      );
    } catch {
      // Ignore
    }

    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_workspace',
        theme: updated.theme,
        defaultCountry: updated.countryCode,
        defaultCurrency: updated.currency,
        searchEngine: updated.searchEngine,
        cacheTtlSeconds: ttl,
        defaultExportFormat: fmt,
      }),
    });
    if (res.ok) {
      flashNotice(notice);
    } else {
      flashNotice(`${notice} (Browser saved; D1 sync unavailable)`);
    }
  };

  const setTheme = (theme: ThemeMode) => {
    void persistWorkspace({ ...prefs, theme }, cacheTtlSeconds, exportFormat, `Theme set to ${theme} mode.`);
  };

  const handleMarketChange = (countryCode: string) => {
    const preset = MARKET_PRESETS.find((m) => m.countryCode === countryCode);
    if (!preset) return;
    void persistWorkspace(
      {
        ...prefs,
        countryCode: preset.countryCode,
        countryName: preset.countryName,
        currency: preset.currency,
        searchEngine: preset.searchEngine,
      },
      cacheTtlSeconds,
      exportFormat,
      `Default market updated to ${preset.countryName} (${preset.currency}).`,
    );
  };

  const handleSaveProvider = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingProviderId) return;
    const extra =
      editingProviderId === 'search-console' && clientSecretInput.trim()
        ? { clientSecret: clientSecretInput.trim() }
        : undefined;
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_provider',
        providerId: editingProviderId,
        apiKey: apiKeyInput.trim() || undefined,
        endpointUrl: endpointInput.trim() || undefined,
        extra,
      }),
    });
    if (!res.ok) {
      setErrorNotice('Could not save provider credential.');
      return;
    }
    setEditingProviderId(null);
    setApiKeyInput('');
    setEndpointInput('');
    setClientSecretInput('');
    await loadSettingsState();
    flashNotice('Provider credential saved securely in D1.');
  };

  const handleClearProvider = async (providerId: string) => {
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_provider',
        providerId,
        clearKey: true,
      }),
    });
    await loadSettingsState();
    flashNotice(`Cleared saved key for ${providerId}.`);
  };

  const handleSetPin = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'set_pin',
        pin: pinInput.trim() || null,
      }),
    });
    const data = (await res.json()) as { error?: string; authEnabled?: boolean };
    if (!res.ok) {
      setErrorNotice(data.error ?? 'Failed to update workspace passphrase.');
      return;
    }
    setPinInput('');
    setAuthEnabled(Boolean(data.authEnabled));
    await loadSettingsState();
    flashNotice(
      data.authEnabled
        ? 'Workspace access passphrase enabled.'
        : 'Workspace access passphrase removed.',
    );
  };

  const maskedMap = new Map(providerConfigs.map((c) => [c.providerId, c]));

  return (
    <div className="space-y-6">
      {savedNotice && (
        <div className="flex items-center gap-2 rounded-xl badge-success px-4 py-2.5 text-xs font-semibold">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}
      {errorNotice && (
        <div className="flex items-center gap-2 rounded-xl badge-danger px-4 py-2.5 text-xs font-semibold">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{errorNotice}</span>
        </div>
      )}

      {/* Workspace Preferences */}
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Workspace Defaults, Theme &amp; Cache Settings
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          High-contrast dark and light themes with India (IN / INR) defaults persisted to browser
          storage and Cloudflare D1.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="workspace-elevated rounded-xl p-4">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Interface Theme
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                  prefs.theme === 'dark'
                    ? 'badge-accent'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Dark (Default)
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                  prefs.theme === 'light'
                    ? 'badge-accent'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                High-Contrast Light
              </button>
            </div>
          </div>

          <div className="workspace-elevated rounded-xl p-4">
            <label
              htmlFor="market-select"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Default Country, Currency &amp; Search Engine
            </label>
            <select
              id="market-select"
              value={prefs.countryCode}
              onChange={(e) => handleMarketChange(e.target.value)}
              className="mt-3 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs font-medium text-[var(--text-primary)]"
            >
              {MARKET_PRESETS.map((preset) => (
                <option key={preset.countryCode} value={preset.countryCode}>
                  {preset.countryName} ({preset.countryCode}) — {preset.currency} (
                  {preset.currencySymbol}) · {preset.searchEngine}
                </option>
              ))}
            </select>
          </div>

          <div className="workspace-elevated rounded-xl p-4">
            <label
              htmlFor="ttl-select"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              KV Response Cache Duration
            </label>
            <select
              id="ttl-select"
              value={cacheTtlSeconds}
              onChange={(e) => {
                const v = Number(e.target.value);
                setCacheTtlSeconds(v);
                void persistWorkspace(prefs, v, exportFormat, 'Cache TTL updated.');
              }}
              className="mt-2.5 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value={900}>15 minutes</option>
              <option value={3600}>1 hour (Recommended)</option>
              <option value={21600}>6 hours</option>
              <option value={86400}>24 hours</option>
            </select>
          </div>

          <div className="workspace-elevated rounded-xl p-4">
            <label
              htmlFor="export-select"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Preferred Export Format
            </label>
            <select
              id="export-select"
              value={exportFormat}
              onChange={(e) => {
                const fmt = e.target.value as 'csv' | 'json';
                setExportFormat(fmt);
                void persistWorkspace(prefs, cacheTtlSeconds, fmt, 'Export preference saved.');
              }}
              className="mt-2.5 h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="csv">CSV (Spreadsheet Ready)</option>
              <option value="json">JSON (Structured Data)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Access Protection & Cloudflare Bindings */}
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Access Protection &amp; Cloudflare Bindings
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Set a passphrase before deploying publicly so your saved research and API settings stay
              private.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadSettingsState()}
            disabled={refreshing}
            className="btn-secondary inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="workspace-elevated rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>D1 Database (`DB`)</span>
              <Database className="h-4 w-4 text-accent" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
              {summary.bindings.d1Configured ? 'Bound & Schema Active' : 'Not Bound'}
            </p>
          </div>
          <div className="workspace-elevated rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>KV Cache (`CACHE`)</span>
              <Database className="h-4 w-4 text-info" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
              {summary.bindings.kvConfigured ? 'Bound & Caching' : 'Not Bound'}
            </p>
          </div>
          <div className="workspace-elevated rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Worker Runtime</span>
              <CheckCircle2 className="h-4 w-4 text-success" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
              Connected
            </p>
          </div>
          <div className="workspace-elevated rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Access Lock</span>
              {authEnabled ? (
                <Lock className="h-4 w-4 text-success" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-warning" />
              )}
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
              {authEnabled ? 'Protected (Passphrase Active)' : 'Unlocked (Local Convenience)'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSetPin} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder={
              authEnabled
                ? 'Enter new passphrase (or leave blank & click Clear Lock)...'
                : 'Set a workspace access passphrase (min 4 chars)...'
            }
            aria-label="Workspace access passphrase"
            className="h-10 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 text-xs text-[var(--text-primary)]"
          />
          <button type="submit" className="btn-primary h-10 rounded-xl px-4 text-xs">
            {pinInput.trim() ? 'Save Passphrase Lock' : authEnabled ? 'Clear Lock' : 'Save Passphrase'}
          </button>
        </form>
      </section>

      {/* Provider Credentials Manager */}
      <section className="workspace-surface rounded-2xl p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Data Providers &amp; Server API Credentials
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Free public providers run out-of-the-box. Optional paid credentials added here are
            stored strictly server-side in D1 (masked in UI) or via Cloudflare Worker secrets.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <th className="pb-2.5 pr-4 font-semibold">Provider</th>
                <th className="pb-2.5 pr-4 font-semibold">Tier</th>
                <th className="pb-2.5 pr-4 font-semibold">Status</th>
                <th className="pb-2.5 pr-4 font-semibold">Credential</th>
                <th className="pb-2.5 text-right font-semibold">Configure</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {summary.providers.map((provider) => {
                const stored = maskedMap.get(provider.id);
                const supportsUiConfig = [
                  'pagespeed',
                  'search-console',
                  'google-ads',
                  'serp-api',
                  'traffic-api',
                  'backlink-api',
                ].includes(provider.id);

                return (
                  <tr key={provider.id} className="align-top">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-[var(--text-primary)]">
                        {provider.name}
                      </div>
                      <p className="mt-0.5 max-w-md text-[11px] text-[var(--text-secondary)]">
                        {provider.description}
                      </p>
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                          provider.tier === 'free_public'
                            ? 'badge-success'
                            : provider.tier === 'free_oauth'
                              ? 'badge-info'
                              : 'badge-warning'
                        }`}
                      >
                        {provider.tier === 'free_public'
                          ? 'Free Public'
                          : provider.tier === 'free_oauth'
                            ? 'Free OAuth'
                            : 'Optional Paid'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      {provider.configured || stored?.hasKey ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Ready
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-warning">
                          <KeyRound className="h-3.5 w-3.5" />
                          Needs Key
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[var(--text-secondary)]">
                      {stored?.maskedKey
                        ? `${stored.maskedKey} (${stored.source})`
                        : provider.envVarHint ?? 'None required'}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {supportsUiConfig && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProviderId(provider.id);
                              setApiKeyInput('');
                              setClientSecretInput('');
                              setEndpointInput(stored?.endpointUrl ?? '');
                            }}
                            className="btn-secondary rounded-lg px-2.5 py-1 text-[11px]"
                          >
                            {stored?.hasKey ? 'Update Key' : 'Add Key'}
                          </button>
                          {stored?.hasKey && stored.source === 'd1' && (
                            <button
                              type="button"
                              onClick={() => void handleClearProvider(provider.id)}
                              className="btn-secondary rounded-lg px-2 py-1 text-[11px] text-danger"
                            >
                              Clear
                            </button>
                          )}
                          {provider.id === 'search-console' && stored?.hasKey && (
                            <a
                              href="/api/gsc/auth"
                              className="btn-primary rounded-lg px-2.5 py-1 text-[11px]"
                            >
                              Connect OAuth
                            </a>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {editingProviderId && (
          <form
            onSubmit={handleSaveProvider}
            className="mt-5 space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Configure Provider: <span className="font-mono text-accent">{editingProviderId}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingProviderId(null)}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  editingProviderId === 'search-console'
                    ? 'Paste Google OAuth Client ID...'
                    : 'Paste API Key / Bearer Token...'
                }
                className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
              />
              {editingProviderId === 'search-console' ? (
                <input
                  type="password"
                  value={clientSecretInput}
                  onChange={(e) => setClientSecretInput(e.target.value)}
                  placeholder="Paste Google OAuth Client Secret..."
                  className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
                />
              ) : (
                <input
                  type="url"
                  value={endpointInput}
                  onChange={(e) => setEndpointInput(e.target.value)}
                  placeholder={
                    editingProviderId === 'serp-api'
                      ? 'Endpoint URL (e.g. https://google.serper.dev/search)'
                      : editingProviderId === 'google-ads'
                        ? 'Keyword Volume REST Endpoint URL (returns { results: [{ keyword, searchVolume, cpc }] })'
                        : 'Optional Provider Endpoint URL...'
                  }
                  className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)]"
                />
              )}
            </div>
            <button type="submit" className="btn-primary h-9 rounded-lg px-4 text-xs">
              Save Server Credential
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
