import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { ensureD1Schema } from '../../lib/db/d1';

export const prerender = false;

const LogExportSchema = z.object({
  reportType: z.string().min(1).max(60),
  format: z.enum(['csv', 'json', 'print']),
  target: z.string().min(1).max(255),
  rowCount: z.number().int().nonnegative(),
});

export const GET: APIRoute = async () => {
  const db = env.DB;
  if (!(await ensureD1Schema(db)) || !db) {
    return Response.json({
      domains: [],
      audits: [],
      savedKeywords: [],
      comparisons: [],
      exports: [],
    });
  }

  const [domains, audits, savedKeywords, comparisons, exports] = await Promise.all([
    db
      .prepare('SELECT id, domain, snapshot_json, source, confidence, created_at FROM domain_history ORDER BY created_at DESC LIMIT 25')
      .all(),
    db
      .prepare('SELECT id, target_url, domain, health_score, critical_count, warning_count, passed_count, pages_crawled, summary_json, created_at FROM seo_audits ORDER BY created_at DESC LIMIT 25')
      .all(),
    db
      .prepare('SELECT * FROM saved_keywords ORDER BY created_at DESC LIMIT 200')
      .all(),
    db
      .prepare('SELECT id, primary_domain, competitor_domain, comparison_json, created_at FROM competitor_comparisons ORDER BY created_at DESC LIMIT 20')
      .all(),
    db
      .prepare('SELECT * FROM export_records ORDER BY created_at DESC LIMIT 30')
      .all(),
  ]);

  return Response.json({
    domains: domains.results,
    audits: audits.results,
    savedKeywords: savedKeywords.results,
    comparisons: comparisons.results,
    exports: exports.results,
  });
};

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = LogExportSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid export record' }, { status: 400 });
  }

  const db = env.DB;
  if (!(await ensureD1Schema(db)) || !db) {
    return Response.json({ ok: false });
  }

  await db
    .prepare(
      `INSERT INTO export_records (id, report_type, format, target, row_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      parsed.data.reportType,
      parsed.data.format,
      parsed.data.target,
      parsed.data.rowCount,
      new Date().toISOString(),
    )
    .run();

  return Response.json({ ok: true });
};
