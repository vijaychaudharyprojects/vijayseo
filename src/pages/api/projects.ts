import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { ensureD1Schema } from '../../lib/db/d1';
import { extractDomainOnly } from '../../lib/security/url-guard';

export const prerender = false;

const ProjectMutationSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    name: z.string().trim().min(1).max(120),
    domain: z.string().trim().min(1).max(255),
    notes: z.string().max(1000).optional(),
  }),
  z.object({
    action: z.literal('delete'),
    id: z.string().min(1),
  }),
]);

export const GET: APIRoute = async () => {
  const db = env.DB;
  if (!(await ensureD1Schema(db)) || !db) {
    return Response.json({ projects: [], savedKeywords: [] });
  }

  const [projRes, kwRes] = await Promise.all([
    db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM saved_keywords sk WHERE sk.project_id = p.id) as keywords_count,
                (SELECT sa.health_score FROM seo_audits sa WHERE sa.project_id = p.id OR sa.domain = p.domain ORDER BY sa.created_at DESC LIMIT 1) as last_audit_score
         FROM projects p ORDER BY p.updated_at DESC LIMIT 100`,
      )
      .all(),
    db
      .prepare('SELECT * FROM saved_keywords ORDER BY created_at DESC LIMIT 200')
      .all(),
  ]);

  return Response.json({
    projects: projRes.results,
    savedKeywords: kwRes.results,
  });
};

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = ProjectMutationSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid project payload' },
      { status: 400 },
    );
  }

  const db = env.DB;
  if (!(await ensureD1Schema(db)) || !db) {
    return Response.json({ error: 'D1 database unavailable.' }, { status: 503 });
  }

  if (parsed.data.action === 'delete') {
    await db.prepare('DELETE FROM projects WHERE id = ?').bind(parsed.data.id).run();
    return Response.json({ ok: true });
  }

  const domCheck = extractDomainOnly(parsed.data.domain);
  if (!domCheck.ok) {
    return Response.json({ error: domCheck.error }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO projects (id, name, domain, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, parsed.data.name, domCheck.domain, parsed.data.notes ?? '', now, now)
    .run();

  return Response.json({
    ok: true,
    project: {
      id,
      name: parsed.data.name,
      domain: domCheck.domain,
      notes: parsed.data.notes ?? '',
      created_at: now,
      updated_at: now,
    },
  });
};
