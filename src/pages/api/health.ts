import type { APIRoute } from 'astro';
import {
  getBindingHealth,
  getProviderStatuses,
  logStructured,
} from '../../lib/providers/status';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  try {
    const bindings = getBindingHealth();
    const providers = getProviderStatuses();

    logStructured('info', 'health_check', {
      path: new URL(request.url).pathname,
      d1Configured: bindings.d1Configured,
      kvConfigured: bindings.kvConfigured,
    });

    return Response.json(
      {
        ok: true,
        service: 'vijayseo',
        phase: 1,
        runtime: 'cloudflare-workers',
        bindings,
        providersConfiguredCount: providers.filter((p) => p.configured).length,
        providersTotalCount: providers.length,
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logStructured('error', 'health_check_failed', { error: message });
    return Response.json(
      { ok: false, error: 'Health check failed' },
      { status: 500 },
    );
  }
};
