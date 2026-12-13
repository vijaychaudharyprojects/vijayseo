import { describe, expect, it } from 'vitest';
import { extractHtmlSignals, isPathAllowedByRobots, parseRobotsTxt } from '../providers/http-inspector';
import { computeExactDomainAge, extractApexDomain } from '../providers/rdap';
import { detectTechnologies } from '../providers/tech-detector';
import {
  constantTimeCompare,
  generateSaltHex,
  hashPinWithSalt,
  signSessionToken,
  verifySessionToken,
} from '../security/auth';
import {
  MARKET_PRESETS,
  resolveEffectiveLanguage,
  resolveMarketPreset,
} from '../config/defaults';
import {
  calculateOpportunityScore,
  classifyKeywordIntent,
  estimatePreliminaryDifficulty,
  matchMonetizationNiche,
} from './scoring';
import { buildToolWebsiteBlueprint } from './tool-blueprint';

describe('RDAP domain parsing & age calculation', () => {
  it('extracts apex domain for standard and multi-part TLDs', () => {
    expect(extractApexDomain('www.toolscluster.in')).toEqual({
      apexDomain: 'toolscluster.in',
      tld: 'in',
    });
    expect(extractApexDomain('blog.example.co.uk')).toEqual({
      apexDomain: 'example.co.uk',
      tld: 'co.uk',
    });
    expect(extractApexDomain('app.example.com')).toEqual({
      apexDomain: 'example.com',
      tld: 'com',
    });
  });

  it('computes exact domain age breakdown in years, months, days', () => {
    const ref = new Date('2026-12-13T00:00:00Z');
    const age = computeExactDomainAge('2021-06-03T00:00:00Z', ref);
    expect(age).not.toBeNull();
    expect(age?.years).toBe(5);
    expect(age?.months).toBe(6);
    expect(age?.days).toBe(10);
    expect(age?.formatted).toBe('5y 6m 10d');
  });
});

describe('HTML inspection, robots.txt & technology detection', () => {
  it('parses metadata, headings, schema, and tech fingerprints accurately', () => {
    const html = `
      <!doctype html>
      <html lang="en">
        <head>
          <title>ToolsCluster — Free Online SEO Tools</title>
          <meta name="description" content="Analyze domains, keywords, and SEO metrics online." />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="generator" content="WordPress 6.6" />
          <link rel="canonical" href="https://toolscluster.in/" />
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>
          <script src="https://www.googletagmanager.com/gtag/js?id=G-ABC12345"></script>
        </head>
        <body>
          <h1>Online SEO & Utility Tools</h1>
          <h2>Domain Utilities</h2>
          <img src="/logo.png" alt="Logo" />
          <img src="/banner.png" />
          <a href="/domain-age">Age Checker</a>
          <a href="https://cloudflare.com">Cloudflare</a>
        </body>
      </html>
    `;

    const extracted = extractHtmlSignals(html, 'https://toolscluster.in/');
    expect(extracted.title).toBe('ToolsCluster — Free Online SEO Tools');
    expect(extracted.language).toBe('en');
    expect(extracted.canonicalUrl).toBe('https://toolscluster.in/');
    expect(extracted.headings.h1).toEqual(['Online SEO & Utility Tools']);
    expect(extracted.structuredDataTypes).toEqual(['WebSite']);
    expect(extracted.images).toEqual({ total: 2, missingAlt: 1 });
    expect(extracted.links.internalCount).toBe(1);
    expect(extracted.links.externalCount).toBe(1);

    const tech = detectTechnologies({
      requestedUrl: 'https://toolscluster.in/',
      finalUrl: 'https://toolscluster.in/',
      hostname: 'toolscluster.in',
      httpsEnabled: true,
      httpStatus: 200,
      statusText: 'OK',
      responseTimeMs: 120,
      redirectChain: [],
      headers: { server: 'cloudflare', 'cf-ray': '12345-BOM' },
      ...extracted,
      xRobotsTag: null,
      rawHtmlSample: html,
      robotsTxt: {
        found: true,
        status: 200,
        sitemaps: [],
        disallowsAll: false,
        disallowRules: [],
        preview: '',
      },
      sitemapXml: { found: false, url: null, urlCount: 0, sampleUrls: [] },
      provenance: {
        origin: 'public_observable',
        confidence: 'high',
        source: 'test',
        fetchedAt: new Date().toISOString(),
      },
    });

    const detectedNames = tech.detected.map((d) => d.name);
    expect(detectedNames).toContain('WordPress');
    expect(detectedNames).toContain('Cloudflare');
    expect(detectedNames).toContain('Google Analytics');
  });

  it('respects robots.txt disallow directives', () => {
    const parsed = parseRobotsTxt(
      'User-agent: *\nDisallow: /wp-admin/\nSitemap: https://example.com/sitemap.xml',
    );
    expect(parsed.disallowsAll).toBe(false);
    expect(parsed.sitemaps).toEqual(['https://example.com/sitemap.xml']);
    expect(isPathAllowedByRobots('/wp-admin/edit.php', parsed.disallowRules)).toBe(false);
    expect(isPathAllowedByRobots('/blog/seo-tips', parsed.disallowRules)).toBe(true);
  });
});

describe('Keyword scoring & monetization honesty', () => {
  it('classifies intents and computes transparent opportunity score factors', () => {
    const intent = classifyKeywordIntent('best crm software pricing india');
    expect(intent.intent).toBe('Transactional');
    expect(intent.commercialIntentScore).toBeGreaterThanOrEqual(80);

    const diff = estimatePreliminaryDifficulty('how to start affiliate marketing step by step');
    expect(diff.isPreliminary).toBe(true);
    expect(diff.difficulty).toBeLessThan(45);

    const opp = calculateOpportunityScore({
      keyword: 'how to start affiliate marketing step by step',
      searchVolume: null,
      autocompleteSignalScore: 70,
      cpc: null,
      currency: 'INR',
      seoDifficulty: diff.difficulty,
      isDifficultyPreliminary: diff.isPreliminary,
      commercialIntentScore: 30,
      intent: 'Informational',
    });
    expect(opp.isPreliminary).toBe(true);
    expect(opp.factors).toHaveLength(4);
    expect(opp.total).toBeGreaterThan(0);
    expect(opp.total).toBeLessThanOrEqual(100);

    const niche = matchMonetizationNiche('term life insurance india', 'INR');
    expect(niche.niche).toBe('Insurance');
    expect(niche.provenanceOrigin).toBe('estimated');
    expect(niche.confidence).toBe('low');
  });

  it('classifies Use / Tool intent, localized markets, KD factors, and tool blueprints', () => {
    const toolIntent = classifyKeywordIntent('jpg converter online');
    expect(toolIntent.intent).toBe('Use / Tool');
    expect(toolIntent.category).toBe('tool_use');

    const jpToolIntent = classifyKeywordIntent('画像 圧縮 ツール');
    expect(jpToolIntent.intent).toBe('Use / Tool');

    const deToolIntent = classifyKeywordIntent('pdf kompressor kostenlos');
    expect(deToolIntent.intent).toBe('Use / Tool');

    const toolDiff = estimatePreliminaryDifficulty('jpg converter', null, { countryCode: 'IN' });
    expect(toolDiff.isPreliminary).toBe(true);
    expect(toolDiff.difficulty).toBeGreaterThanOrEqual(65);
    expect(toolDiff.factors.length).toBeGreaterThanOrEqual(3);

    const toolCpcIn = matchMonetizationNiche('jpg converter', 'INR', 'IN');
    expect(toolCpcIn.niche).toBe('Online Utilities & Converters');
    expect(toolCpcIn.indicativeCpc).not.toBeNull();

    const toolCpcJp = matchMonetizationNiche('jpg converter', 'JPY', 'JP');
    expect(toolCpcJp.indicativeCpc).toBeGreaterThan(20);

    expect(MARKET_PRESETS.some((m) => m.countryCode === 'JP')).toBe(true);
    expect(resolveMarketPreset('JP').currency).toBe('JPY');
    expect(resolveEffectiveLanguage('JP', 'auto')).toBe('ja');
    expect(resolveEffectiveLanguage('DE', 'en')).toBe('en');

    const blueprint = buildToolWebsiteBlueprint('jpg to webp converter', toolCpcIn.niche, 'Use / Tool');
    expect(blueprint.suggestedSlug).toBe('/jpg-to-webp-converter');
    expect(blueprint.coreFeatures.length).toBeGreaterThanOrEqual(3);
    expect(blueprint.seoStructure.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Web Crypto HMAC auth & PIN hashing', () => {
  it('signs and verifies session tokens and salted PIN hashes', async () => {
    const salt = generateSaltHex();
    const hash = await hashPinWithSalt('vijay-secret-2026', salt);
    const sameHash = await hashPinWithSalt('vijay-secret-2026', salt);
    expect(await constantTimeCompare(hash, sameHash)).toBe(true);

    const token = await signSessionToken('test-signing-secret', 300);
    expect(await verifySessionToken(token, 'test-signing-secret')).toBe(true);
    expect(await verifySessionToken(token, 'wrong-secret')).toBe(false);
  });
});
