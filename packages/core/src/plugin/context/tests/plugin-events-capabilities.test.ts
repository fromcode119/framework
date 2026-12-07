import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginEventsCapabilities } from '@core/plugin/context/plugin-events-capabilities';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { RequestContextUtils } from '@core/context/request-context';

/**
 * A site is offered only the capabilities of plugins it runs. The registry is process-wide, so a
 * site's plan editor listed the plan limits of a plugin the site had never switched on.
 */
describe('PluginEventsCapabilities.forCurrentSite', () => {
  afterEach(() => vi.restoreAllMocks());

  const providers = [
    { capability: 'sample.limit', slug: 'sample-on', id: 'seats' },
    { capability: 'sample.limit', slug: 'sample-off', id: 'messages' },
    { capability: 'sample.limit', slug: 'sample-bundled', id: 'storage' },
  ];

  it('keeps only providers whose plugin the current site runs, or the framework ships', () => {
    vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue('site-a' as any);
    vi.spyOn(PluginTenantAccess, 'isEnabledForCurrentTenant').mockImplementation((slug: string) => slug === 'sample-on');
    vi.spyOn(PluginTenantAccess, 'isBundledSlug').mockImplementation((slug: string) => slug === 'sample-bundled');

    expect(PluginEventsCapabilities.forCurrentSite(providers).map((p) => p.slug)).toEqual(['sample-on', 'sample-bundled']);
  });

  it('keeps every provider when there is no site in the request (boot, platform work)', () => {
    vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue(undefined as any);
    const enabled = vi.spyOn(PluginTenantAccess, 'isEnabledForCurrentTenant');

    expect(PluginEventsCapabilities.forCurrentSite(providers)).toHaveLength(3);
    expect(enabled).not.toHaveBeenCalled();
  });
});
