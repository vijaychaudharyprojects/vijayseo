import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { ensureD1Schema } from '../../../lib/db/d1';

export const prerender = false;

const SaveKeywordSchema = z.object({
  action: z.enum(['save', 'bulk_import', 'delete']),
  id: z.string().optional(),
  projectId: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        keyword: z.string().trim().min(1).max(200),
        country: z.string().default('IN'),
        currency: z.string().default('INR'),
        searchVolume: z.number().int().nonnegative().nullable().optional(),
        cpc: z.number().nonnegative().nullable().optional(),
        seoDifficulty: z.number().int().min(0).max(100).nullable().optional(),
        opportunityScore: z.number().int().min(0).max(100).nullable().optional(),
        intent: z.string().optional(),
        dataOrigin: z.string().default('estimated'),
        confidence: z.string().default('low'),
        source: z.string().default('User Saved'),
        notes: z.string().optional(),
      }),
    )
    .max(200)
    .optional(),
});

export const GET: APIRoute = async ({ url }) => {
  const db = env.DB;
  if (!(await ensureD1Schema(db)) || !db) {
    return Response.json({ keywords: [] });
  }
  const projectId = url.searchParams.get('projectId');
  const res = projectId
    ? await db
        .prepare('SELECT * FROM saved_keywords WHERE project_id = ? ORDER BY created_at DESC LIMIT 250')
        .bind(projectId)
        .all()
    : await db
        .prepare('SELECT * FROM saved_keywords ORDER BY created_at DESC LIMIT 250')
        .all();

  return Response.json({ keywords: res.results });
};

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = SaveKeywordSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
      { status: 400 },
    );
  }

  const db = env.DB;
  if (!(await ensureD1Schema(db)) || !db) {
    return Response.json({ error: 'D1 database unavailable' }, { status: 503 });
  }

  if (parsed.data.action === 'delete' && parsed.data.id) {
    await db
      .prepare('DELETE FROM saved_keywords WHERE id = ?')
      .bind(parsed.data.id)
      .run();
    return Response.json({ ok: true });
  }

  const items = parsed.data.items ?? [];
  if (items.length === 0) {
    return Response.json({ error: 'No keywords provided' }, { status: 400 });
  }

  const now = new Date().toISOString();
  const stmts = items.map((item) =>
    db
      .prepare(
        `INSERT INTO saved_keywords (id, project_id, keyword, country, currency, search_volume, cpc, seo_difficulty, opportunity_score, intent, data_origin, confidence, source, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        parsed.data.projectId ?? null,
        item.keyword,
        item.country,
        item.currency,
        item.searchVolume ?? null,
        item.cpc ?? null,
        item.seoDifficulty ?? null,
        item.opportunityScore ?? null,
        item.intent ?? 'Informational',
        item.dataOrigin,
        item.confidence,
        item.source,
        item.notes ?? '',
        now,
      ),
  );

  await db.batch(stmts);
  return Response.json({ ok: true, inserted: items.length });
};
