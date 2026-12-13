import type { APIRoute } from 'astro';
import { getDashboardSummary, logStructured } from '../../../lib/providers/status';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  try {
    const summary = await getDashboardSummary();
    logStructured('info', 'dashboard_summary', {
      path: new URL(request.url).pathname,
    });

    return Response.json(summary, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logStructured('error', 'dashboard_summary_failed', { error: message });
    return Response.json(
      { error: 'Unable to load dashboard summary' },
      { status: 500 },
    );
  }
};
