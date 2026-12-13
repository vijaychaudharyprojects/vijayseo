import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit } from '../../../lib/cache/kv-cache';
import { ensureD1Schema, recordResearchActivity } from '../../../lib/db/d1';
import { resolveProviderCredential } from '../../../lib/providers/config-store';
import { runPageSpeedInsights } from '../../../lib/providers/pagespeed';
import { logStructured } from '../../../lib/providers/status';
import { runSiteAudit } from '../../../lib/seo/site-audit';
import { sanitizeAndValidateUrl } from '../../../lib/security/url-guard';

export const prerender = false;

const AuditSchema = z.object({
  url: z.string().trim().min(1).max(2048),
  maxPages: z.number().int().min(1).max(8).default(5),
  includePageSpeed: z.boolean().default(true),
  strategy: z.enum(['mobile', 'desktop']).default('mobile'),
});

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = AuditSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid audit URL' },
      { status: 400 },
    );
  }

  const check = sanitizeAndValidateUrl(parsed.data.url);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  const rl = await checkRateLimit(env.CACHE, 'site-audit', 25, 300);
  if (!rl.allowed) {
    return Response.json(
      { error: 'Rate limit reached for site audits. Please wait a few minutes.' },
      { status: 429 },
    );
  }

  const psCred = await resolveProviderCredential(env.DB, 'pagespeed');
  const pagespeedPromise = parsed.data.includePageSpeed
    ? runPageSpeedInsights(check.target.url, psCred.apiKey, parsed.data.strategy)
    : Promise.resolve(null);

  const [pagespeed] = await Promise.all([pagespeedPromise]);
  const report = await runSiteAudit(check.target.url, {
    maxPages: parsed.data.maxPages,
    pagespeed,
  });

  if (env.DB && (await ensureD1Schema(env.DB))) {
    const auditId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO seo_audits (id, project_id, target_url, domain, health_score, critical_count, warning_count, passed_count, pages_crawled, summary_json, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        auditId,
        report.targetUrl,
        report.domain,
        report.healthScore,
        report.summaryCounts.critical,
        report.summaryCounts.warnings,
        report.summaryCounts.passed,
        report.summaryCounts.pagesCrawled,
        JSON.stringify(report).slice(0, 65000),
        report.auditedAt,
      )
      .run()
      .catch(() => {});

    const issueStmts = report.issues.slice(0, 30).map((issue) =>
      env.DB.prepare(
        `INSERT INTO audit_issues (id, audit_id, severity, category, code, title, description, recommendation, affected_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        auditId,
        issue.severity,
        issue.category,
        issue.code,
        issue.title,
        issue.description,
        issue.recommendation,
        issue.affectedUrl ?? report.targetUrl,
      ),
    );
    await env.DB.batch(issueStmts).catch(() => {});

    await recordResearchActivity(env.DB, {
      toolType: 'audit',
      target: report.domain,
      toolHref: `/audit?q=${encodeURIComponent(report.targetUrl)}`,
      summaryText: `Score ${report.healthScore}/100 · ${report.summaryCounts.critical} critical · ${report.summaryCounts.pagesCrawled} pages`,
      dataOrigin: 'public_observable',
      confidence: 'high',
      source: 'Edge Technical Crawler + PageSpeed v5',
    });
  }

  logStructured('info', 'site_audit_completed', {
    domain: report.domain,
    healthScore: report.healthScore,
    pagesCrawled: report.summaryCounts.pagesCrawled,
  });

  return Response.json(report);
};
