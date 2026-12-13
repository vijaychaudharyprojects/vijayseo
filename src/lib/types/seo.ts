export type DataOrigin =
  | 'actual_provider'
  | 'first_party_verified'
  | 'public_observable'
  | 'estimated'
  | 'unavailable';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'insufficient';

export type ToolAvailabilityStatus =
  | 'operational'
  | 'partial'
  | 'requires_api_key'
  | 'planned';

export type ThemeMode = 'dark' | 'light';

export interface MetricProvenance {
  origin: DataOrigin;
  confidence: ConfidenceLevel;
  source: string;
  fetchedAt: string;
  methodology?: string;
  note?: string;
}

export interface WorkspacePreferences {
  theme: ThemeMode;
  countryCode: string;
  countryName: string;
  currency: string;
  searchEngine: string;
}

export interface RecentResearchItem {
  id: string;
  type: 'domain' | 'keyword' | 'audit' | 'competitor' | 'bulk';
  target: string;
  toolHref: string;
  analyzedAt: string;
  provenance: MetricProvenance;
}

export interface SavedProjectSummary {
  id: string;
  name: string;
  domain: string;
  keywordsCount: number;
  lastAuditScore: number | null;
  updatedAt: string;
}

export interface ProviderDescriptor {
  id: string;
  name: string;
  category:
    | 'domain_dns'
    | 'performance'
    | 'search_console'
    | 'keywords'
    | 'serp'
    | 'traffic'
    | 'backlinks';
  tier: 'free_public' | 'free_oauth' | 'optional_paid';
  configured: boolean;
  requiresKey: boolean;
  envVarHint?: string;
  description: string;
  capabilities: string[];
}

export interface BindingHealth {
  workerRuntime: boolean;
  d1Configured: boolean;
  kvConfigured: boolean;
  queuesConfigured: boolean;
  authProtected: boolean;
}

export interface DashboardSummary {
  stats: {
    domainsAnalyzed: number;
    keywordsResearched: number;
    savedKeywords: number;
    completedAudits: number;
    savedProjects: number;
  };
  recentActivity: RecentResearchItem[];
  savedProjects: SavedProjectSummary[];
  bindings: BindingHealth;
  providers: ProviderDescriptor[];
  defaults: {
    countryCode: string;
    countryName: string;
    currency: string;
    searchEngine: string;
    theme: ThemeMode;
  };
  generatedAt: string;
}
