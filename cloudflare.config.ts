import { bindings, defineConfig } from 'cf/config';

export default defineConfig(() => ({
  worker: {
    name: 'vijayseo',
    compatibilityDate: '2026-12-08',
    compatibilityFlags: ['nodejs_compat'],
    observability: {
      enabled: true,
      logs: {
        enabled: true,
        headSamplingRate: 1,
        invocationLogs: true,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.1,
      },
      issues: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: '404-page',
    },
    env: {
      APP_ENV: bindings.text('production'),
      DEFAULT_COUNTRY: bindings.text('IN'),
      DEFAULT_CURRENCY: bindings.text('INR'),
      DEFAULT_SEARCH_ENGINE: bindings.text('google.co.in'),
      CACHE: bindings.kv(),
      DB: bindings.d1({ name: 'vijayseo-db' }),
    },
  },
}));
