import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { checkRateLimit } from '../../../lib/cache/kv-cache';
import { recordResearchActivity } from '../../../lib/db/d1';
import { inspectWebsite } from '../../../lib/providers/http-inspector';
import { classifyKeywordIntent } from '../../../lib/seo/scoring';
import { extractDomainOnly } from '../../../lib/security/url-guard';

export const prerender = false;

const KeywordGapSchema = z.object({
  myDomain: z.string().trim().min(1).max(255),
  competitorDomain: z.string().trim().min(1).max(255),
  myKeywords: z.array(z.string().trim().min(1)).max(500).optional(),
  competitorKeywords: z.array(z.string().trim().min(1)).max(500).optional(),
});

export interface GapKeywordEntry {
  keyword: string;
  bucket: 'competitor_only' | 'shared' | 'my_only';
  intent: string;
  commercialScore: number;
  isLongTail: boolean;
  source: string;
}

function extractTopicPhrasesFromPage(
  page: Awaited<ReturnType<typeof inspectWebsite>>,
): string[] {
  const rawChunks = [
    page.title ?? '',
    page.metaDescription ?? '',
    ...page.headings.h1,
    ...page.headings.h2,
  ]
    .map((s) => s.replace(/[|•–—:()[\]]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase())
    .filter((s) => s.length >= 4 && s.length <= 80);

  const phrases = new Set<string>();
  for (const chunk of rawChunks) {
    const words = chunk.split(/\s+/).filter((w) => w.length >= 2);
    if (words.length >= 2 && words.length <= 8) {
      phrases.add(words.join(' '));
    } else if (words.length > 8) {
      phrases.add(words.slice(0, 5).join(' '));
    }
  }
  return [...phrases];
}

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const parsed = KeywordGapSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Provide both your domain and a competitor domain.' },
      { status: 400 },
    );
  }

  const myCheck = extractDomainOnly(parsed.data.myDomain);
  const compCheck = extractDomainOnly(parsed.data.competitorDomain);
  if (!myCheck.ok) return Response.json({ error: myCheck.error }, { status: 400 });
  if (!compCheck.ok) return Response.json({ error: compCheck.error }, { status: 400 });

  const rl = await checkRateLimit(env.CACHE, 'keyword-gap', 40, 300);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit reached.' }, { status: 429 });
  }

  const hasImportedLists =
    (parsed.data.myKeywords && parsed.data.myKeywords.length > 0) ||
    (parsed.data.competitorKeywords && parsed.data.competitorKeywords.length > 0);

  let myList = (parsed.data.myKeywords ?? []).map((k) => k.toLowerCase());
  let compList = (parsed.data.competitorKeywords ?? []).map((k) => k.toLowerCase());
  let mode: 'imported_rankings' | 'live_content_topic_gap' = 'imported_rankings';
  let statusMessage =
    'Comparing your uploaded/GSC keyword list against competitor keyword list.';

  if (!hasImportedLists) {
    mode = 'live_content_topic_gap';
    statusMessage =
      'No Search Console or keyword ranking CSV was uploaded, so VijaySEO compared live homepage Title, Meta Description, and H1/H2 topic coverage between both domains (public content signals, not ranking positions).';
    const [myPage, compPage] = await Promise.all([
      inspectWebsite(`https://${myCheck.domain}`, { includeRobotsAndSitemap: false }),
      inspectWebsite(`https://${compCheck.domain}`, { includeRobotsAndSitemap: false }),
    ]);
    myList = extractTopicPhrasesFromPage(myPage);
    compList = extractTopicPhrasesFromPage(compPage);
  }

  const mySet = new Set(myList);
  const compSet = new Set(compList);
  const sourceLabel =
    mode === 'imported_rankings'
      ? 'Imported / GSC Keyword Dataset'
      : 'Live HTML Title & Heading Topic Extraction';

  const entries: GapKeywordEntry[] = [];
  const seen = new Set<string>();

  for (const kw of compSet) {
    if (seen.has(kw)) continue;
    seen.add(kw);
    const { intent, commercialIntentScore } = classifyKeywordIntent(kw);
    entries.push({
      keyword: kw,
      bucket: mySet.has(kw) ? 'shared' : 'competitor_only',
      intent,
      commercialScore: commercialIntentScore,
      isLongTail: kw.split(/\s+/).length >= 4,
      source: sourceLabel,
    });
  }

  for (const kw of mySet) {
    if (seen.has(kw)) continue;
    seen.add(kw);
    const { intent, commercialIntentScore } = classifyKeywordIntent(kw);
    entries.push({
      keyword: kw,
      bucket: 'my_only',
      intent,
      commercialScore: commercialIntentScore,
      isLongTail: kw.split(/\s+/).length >= 4,
      source: sourceLabel,
    });
  }

  entries.sort((a, b) => b.commercialScore - a.commercialScore);

  await recordResearchActivity(env.DB, {
    toolType: 'competitor',
    target: `${myCheck.domain} vs ${compCheck.domain}`,
    toolHref: `/keyword-gap`,
    summaryText: `${entries.filter((e) => e.bucket === 'competitor_only').length} competitor gaps identified`,
    dataOrigin: mode === 'imported_rankings' ? 'first_party_verified' : 'public_observable',
    confidence: mode === 'imported_rankings' ? 'high' : 'medium',
    source: sourceLabel,
  });

  return Response.json({
    myDomain: myCheck.domain,
    competitorDomain: compCheck.domain,
    mode,
    statusMessage,
    counts: {
      competitorOnly: entries.filter((e) => e.bucket === 'competitor_only').length,
      shared: entries.filter((e) => e.bucket === 'shared').length,
      myOnly: entries.filter((e) => e.bucket === 'my_only').length,
      commercialGaps: entries.filter(
        (e) => e.bucket === 'competitor_only' && e.commercialScore >= 60,
      ).length,
      longTailGaps: entries.filter(
        (e) => e.bucket === 'competitor_only' && e.isLongTail,
      ).length,
    },
    entries,
    analyzedAt: new Date().toISOString(),
  });
};
