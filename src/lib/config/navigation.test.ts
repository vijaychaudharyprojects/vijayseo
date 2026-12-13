import { describe, expect, it } from 'vitest';
import { DEFAULT_WORKSPACE_PREFERENCES } from './defaults';
import { NAV_TOOLS, getToolByHref, getToolById } from './navigation';

describe('navigation & defaults registry', () => {
  it('contains all 17 primary sidebar tools with unique routes and IDs', () => {
    expect(NAV_TOOLS).toHaveLength(17);
    const ids = new Set(NAV_TOOLS.map((t) => t.id));
    const hrefs = new Set(NAV_TOOLS.map((t) => t.href));
    expect(ids.size).toBe(17);
    expect(hrefs.size).toBe(17);
  });

  it('marks all 17 modules as operational', () => {
    for (const tool of NAV_TOOLS) {
      expect(tool.status).toBe('operational');
    }
  });

  it('resolves routes accurately', () => {
    expect(getToolByHref('/')?.id).toBe('overview');
    expect(getToolByHref('/domain/')?.id).toBe('domain');
    expect(getToolById('settings')?.href).toBe('/settings');
    expect(getToolById('domain-age')?.href).toBe('/domain-age');
  });

  it('defaults to India / INR / dark mode', () => {
    expect(DEFAULT_WORKSPACE_PREFERENCES.countryCode).toBe('IN');
    expect(DEFAULT_WORKSPACE_PREFERENCES.currency).toBe('INR');
    expect(DEFAULT_WORKSPACE_PREFERENCES.theme).toBe('dark');
  });
});
