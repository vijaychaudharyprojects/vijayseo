import { useEffect, useMemo, useState, type ReactNode, type SubmitEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shield,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  DEFAULT_WORKSPACE_PREFERENCES,
  MARKET_PRESETS,
} from '../../lib/config/defaults';
import {
  NAV_GROUPS,
  NAV_TOOLS,
  type NavGroupId,
} from '../../lib/config/navigation';
import type { ThemeMode, WorkspacePreferences } from '../../lib/types/seo';
import { NavIcon } from './NavIcons';

const STORAGE_KEYS = {
  theme: 'vijayseo:theme',
  collapsed: 'vijayseo:sidebar-collapsed',
  preferences: 'vijayseo:preferences',
} as const;

function looksLikeDomainOrUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed);
}

export function AppShell({
  currentPath,
  pageTitle,
  pageSubtitle,
  children,
}: {
  currentPath: string;
  pageTitle: string;
  pageSubtitle?: string;
  children: ReactNode;
}) {
  const normalizedPath =
    currentPath === '/' ? '/' : currentPath.replace(/\/+$/, '');

  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [marketMenuOpen, setMarketMenuOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [prefs, setPrefs] = useState<WorkspacePreferences>(
    DEFAULT_WORKSPACE_PREFERENCES,
  );
  const [openGroups, setOpenGroups] = useState<Record<NavGroupId, boolean>>({
    workspace: true,
    domain: true,
    keywords: true,
    technical: true,
    system: true,
  });

  useEffect(() => {
    try {
      const storedTheme = localStorage.getItem(STORAGE_KEYS.theme);
      if (storedTheme === 'light' || storedTheme === 'dark') {
        setTheme(storedTheme);
        document.documentElement.dataset.theme = storedTheme;
      } else {
        const docTheme = document.documentElement.dataset.theme;
        if (docTheme === 'light' || docTheme === 'dark') {
          setTheme(docTheme);
        }
      }

      const storedCollapsed = localStorage.getItem(STORAGE_KEYS.collapsed);
      if (storedCollapsed === 'true') {
        setSidebarCollapsed(true);
      }

      const storedPrefs = localStorage.getItem(STORAGE_KEYS.preferences);
      if (storedPrefs) {
        const parsed = JSON.parse(storedPrefs) as Partial<WorkspacePreferences>;
        setPrefs((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setMarketMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEYS.theme, next);
      const updated = { ...prefs, theme: next };
      setPrefs(updated);
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(updated));
      window.dispatchEvent(
        new CustomEvent('vijayseo:preferences', { detail: updated }),
      );
    } catch {
      // Ignore storage errors
    }
  };

  const toggleSidebarCollapsed = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      localStorage.setItem(STORAGE_KEYS.collapsed, String(next));
    } catch {
      // Ignore storage errors
    }
  };

  const selectMarket = (preset: (typeof MARKET_PRESETS)[number]) => {
    const updated: WorkspacePreferences = {
      ...prefs,
      countryCode: preset.countryCode,
      countryName: preset.countryName,
      currency: preset.currency,
      searchEngine: preset.searchEngine,
    };
    setPrefs(updated);
    setMarketMenuOpen(false);
    try {
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(updated));
      window.dispatchEvent(
        new CustomEvent('vijayseo:preferences', { detail: updated }),
      );
    } catch {
      // Ignore storage errors
    }
  };

  const handleQuickSearch = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = quickQuery.trim();
    if (!cleaned) return;
    const destination = looksLikeDomainOrUrl(cleaned)
      ? `/domain?q=${encodeURIComponent(cleaned)}`
      : `/keywords?q=${encodeURIComponent(cleaned)}&country=${encodeURIComponent(prefs.countryCode)}`;
    window.location.href = destination;
  };

  const activeMarket = useMemo(
    () =>
      MARKET_PRESETS.find((m) => m.countryCode === prefs.countryCode) ??
      MARKET_PRESETS[0],
    [prefs.countryCode],
  );

  const toggleGroup = (id: NavGroupId) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderNavContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div
        className={`flex h-16 items-center justify-between border-b border-[var(--border-subtle)] ${
          sidebarCollapsed && !isMobile ? 'gap-1 px-1.5' : 'gap-2 px-3.5'
        }`}
      >
        <a
          href="/"
          aria-label="VijaySEO Home"
          className="flex min-w-0 items-center overflow-hidden rounded-lg focus:outline-none"
        >
          {sidebarCollapsed && !isMobile ? (
            <img
              src="/logo-icon.webp"
              alt="VijaySEO"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 object-contain"
            />
          ) : (
            <div className="flex items-center overflow-hidden rounded-lg border border-indigo-500/25 bg-[#050b1f] shadow-sm">
              <img
                src="/logo.webp"
                alt="VijaySEO — Research, Analyze, Grow"
                width={944}
                height={332}
                className="h-[50px] w-auto max-w-[178px] object-contain"
              />
            </div>
          )}
        </a>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`hidden shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:flex ${
              sidebarCollapsed ? 'h-7 w-6' : 'h-8 w-8'
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Scrollable tool groups */}
      <nav
        aria-label="Primary SEO Tools"
        className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3"
      >
        {NAV_GROUPS.map((group) => {
          const items = NAV_TOOLS.filter((tool) => tool.group === group.id);
          const isOpen = openGroups[group.id];
          return (
            <div key={group.id}>
              {(!sidebarCollapsed || isMobile) && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="mb-1 flex w-full items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                >
                  <span>{group.label}</span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              )}

              {(isOpen || (sidebarCollapsed && !isMobile)) && (
                <ul className="space-y-0.5">
                  {items.map((tool) => {
                    const isActive = normalizedPath === tool.href;
                    return (
                      <li key={tool.id}>
                        <a
                          href={tool.href}
                          onClick={() => isMobile && setMobileMenuOpen(false)}
                          title={sidebarCollapsed && !isMobile ? tool.title : undefined}
                          className={`group flex min-h-[38px] items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                            isActive
                              ? 'bg-[var(--bg-active)] text-[var(--text-primary)] ring-1 ring-inset ring-indigo-500/30'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                          } ${sidebarCollapsed && !isMobile ? 'justify-center px-0' : ''}`}
                        >
                          <NavIcon
                            name={tool.icon}
                            className={`h-4 w-4 shrink-0 ${
                              isActive
                                ? 'text-accent'
                                : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
                            }`}
                          />
                          {(!sidebarCollapsed || isMobile) && (
                            <>
                              <span className="flex-1 truncate">{tool.title}</span>
                              {tool.status === 'operational' ? (
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                                  title="Live operational tool"
                                />
                              ) : (
                                <span className="shrink-0 rounded px-1 py-0.2 text-[10px] font-medium text-[var(--text-muted)]">
                                  P{tool.phase}
                                </span>
                              )}
                            </>
                          )}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer status */}
      <div className="border-t border-[var(--border-subtle)] p-2.5">
        {!sidebarCollapsed || isMobile ? (
          <a
            href="/settings"
            className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs transition-colors hover:border-[var(--border-strong)]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="h-3.5 w-3.5 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="truncate font-medium text-[var(--text-primary)]">
                  Cloudflare Edge
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  All SEO Modules Live
                </p>
              </div>
            </div>
          </a>
        ) : (
          <a
            href="/settings"
            title="Cloudflare Edge & Settings"
            className="flex h-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-success hover:border-[var(--border-strong)]"
          >
            <Shield className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-[width] duration-200 lg:block ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Navigation */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-3.5 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>

            <form
              onSubmit={handleQuickSearch}
              className="relative flex w-full max-w-md items-center"
            >
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="search"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Analyze domain (example.com) or keyword..."
                aria-label="Quick domain or keyword search"
                className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-16 pl-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500/60 focus:outline-none sm:text-[13px]"
              />
              <button
                type="submit"
                className="absolute right-1.5 rounded-md bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Go
              </button>
            </form>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Market / Currency Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMarketMenuOpen((prev) => !prev)}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                title="Default market and currency"
              >
                <span className="font-mono text-[11px] font-semibold text-accent">
                  {activeMarket.countryCode}
                </span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">
                  {activeMarket.currency} ({activeMarket.currencySymbol})
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>

              {marketMenuOpen && (
                <div className="absolute right-0 mt-1.5 max-h-80 w-60 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-xl">
                  <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Default Market
                  </div>
                  {MARKET_PRESETS.map((preset) => {
                    const selected = preset.countryCode === prefs.countryCode;
                    return (
                      <button
                        key={preset.countryCode}
                        type="button"
                        onClick={() => selectMarket(preset)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                          selected
                            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>{preset.countryName}</span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {preset.currency} {preset.currencySymbol}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Theme Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {/* Personal Workspace / Settings shortcut */}
            <a
              href="/settings"
              className="hidden h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] sm:flex"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              <span>Workspace</span>
            </a>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="workspace-backdrop min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          <div className="mx-auto max-w-[1400px]">
            <div className="mb-6 flex flex-col gap-1 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                  {pageTitle}
                </h1>
                {pageSubtitle && (
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    {pageSubtitle}
                  </p>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs text-[var(--text-muted)] sm:mt-0">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[var(--text-secondary)]">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>Market: {activeMarket.countryName} ({activeMarket.currency})</span>
                </span>
              </div>
            </div>

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
