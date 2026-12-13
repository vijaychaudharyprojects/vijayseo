-- VijaySEO Cloudflare D1 Initial Schema (0001)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT 'Personal Workspace',
  pin_hash TEXT,
  pin_salt TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  theme TEXT NOT NULL DEFAULT 'dark',
  default_country TEXT NOT NULL DEFAULT 'IN',
  default_currency TEXT NOT NULL DEFAULT 'INR',
  search_engine TEXT NOT NULL DEFAULT 'google.co.in',
  cache_ttl_seconds INTEGER NOT NULL DEFAULT 3600,
  default_export_format TEXT NOT NULL DEFAULT 'csv',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS domains (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL UNIQUE,
  tld TEXT,
  created_date TEXT,
  expiry_date TEXT,
  registrar TEXT,
  latest_http_status INTEGER,
  latest_title TEXT,
  technologies_json TEXT,
  last_analyzed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS domain_history (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL,
  project_id TEXT,
  snapshot_json TEXT NOT NULL,
  source TEXT NOT NULL,
  confidence TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS keywords (
  id TEXT PRIMARY KEY,
  keyword TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'IN',
  language TEXT NOT NULL DEFAULT 'en',
  intent TEXT NOT NULL,
  category TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(keyword, country, language)
);

CREATE TABLE IF NOT EXISTS keyword_metrics (
  id TEXT PRIMARY KEY,
  keyword_id TEXT NOT NULL,
  search_volume INTEGER,
  cpc REAL,
  currency TEXT NOT NULL DEFAULT 'INR',
  paid_competition REAL,
  seo_difficulty INTEGER,
  opportunity_score INTEGER,
  commercial_intent INTEGER,
  data_origin TEXT NOT NULL,
  confidence TEXT NOT NULL,
  source TEXT NOT NULL,
  methodology TEXT,
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_keywords (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  keyword TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'IN',
  currency TEXT NOT NULL DEFAULT 'INR',
  search_volume INTEGER,
  cpc REAL,
  seo_difficulty INTEGER,
  opportunity_score INTEGER,
  intent TEXT,
  data_origin TEXT NOT NULL,
  confidence TEXT NOT NULL,
  source TEXT NOT NULL,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_comparisons (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  primary_domain TEXT NOT NULL,
  competitor_domain TEXT NOT NULL,
  comparison_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seo_audits (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  target_url TEXT NOT NULL,
  domain TEXT NOT NULL,
  health_score INTEGER NOT NULL,
  critical_count INTEGER NOT NULL DEFAULT 0,
  warning_count INTEGER NOT NULL DEFAULT 0,
  passed_count INTEGER NOT NULL DEFAULT 0,
  pages_crawled INTEGER NOT NULL DEFAULT 1,
  summary_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_issues (
  id TEXT PRIMARY KEY,
  audit_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  recommendation TEXT NOT NULL,
  affected_url TEXT
);

CREATE TABLE IF NOT EXISTS provider_configs (
  provider_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  api_key TEXT,
  endpoint_url TEXT,
  extra_json TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS research_history (
  id TEXT PRIMARY KEY,
  tool_type TEXT NOT NULL,
  target TEXT NOT NULL,
  tool_href TEXT NOT NULL,
  summary_text TEXT,
  data_origin TEXT NOT NULL,
  confidence TEXT NOT NULL,
  source TEXT NOT NULL,
  payload_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS export_records (
  id TEXT PRIMARY KEY,
  report_type TEXT NOT NULL,
  format TEXT NOT NULL,
  target TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_research_history_created ON research_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_keywords_project ON saved_keywords(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_seo_audits_domain ON seo_audits(domain, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_issues_audit ON audit_issues(audit_id);
CREATE INDEX IF NOT EXISTS idx_domain_history_domain ON domain_history(domain, created_at DESC);
