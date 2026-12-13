import type { APIRoute } from 'astro';
import { z } from 'zod';
import { logStructured } from '../../lib/providers/status';
import {
  SafeKeywordInputSchema,
  sanitizeAndValidateUrl,
} from '../../lib/security/url-guard';

export const prerender = false;

const ValidateRequestSchema = z.object({
  mode: z.enum(['domain', 'keyword']),
  query: z.string().trim().min(1, 'Input is required').max(2048),
});

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json().catch(() => null);
    const parsed = ValidateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          valid: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid request payload',
        },
        { status: 400 },
      );
    }

    if (parsed.data.mode === 'domain') {
      const result = sanitizeAndValidateUrl(parsed.data.query);
      if (!result.ok) {
        logStructured('warn', 'target_validation_blocked', {
          mode: 'domain',
          reason: result.error,
        });
        return Response.json(
          { valid: false, error: result.error },
          { status: 400 },
        );
      }
      return Response.json(
        {
          valid: true,
          mode: 'domain',
          normalized: result.target,
        },
        { status: 200 },
      );
    }

    const kwResult = SafeKeywordInputSchema.safeParse(parsed.data.query);
    if (!kwResult.success) {
      return Response.json(
        {
          valid: false,
          error: kwResult.error.issues[0]?.message ?? 'Invalid keyword',
        },
        { status: 400 },
      );
    }

    return Response.json(
      {
        valid: true,
        mode: 'keyword',
        normalized: { keyword: kwResult.data },
      },
      { status: 200 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logStructured('error', 'validate_target_failed', { error: message });
    return Response.json(
      { valid: false, error: 'Validation request failed' },
      { status: 500 },
    );
  }
};
