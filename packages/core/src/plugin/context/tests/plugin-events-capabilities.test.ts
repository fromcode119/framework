import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginEventsCapabilities } from '@core/plugin/context/plugin-events-capabilities';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { RequestContextUtils } from '@core/context/request-context';
import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';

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

describe('PluginEventsCapabilities.build — provide', () => {
  it('keeps the unit a provider declares, so a consumer can say "7 days" instead of a bare 7', () => {
    const plugin = { manifest: { slug: 'sample-unit-provider', namespace: 'org.sample' } } as any;
    const security = { hasCapability: () => true, handleViolation: () => undefined };
    const { capabilities } = PluginEventsCapabilities.build(plugin, {} as any, security, { warn: () => undefined } as any, () => undefined, () => undefined);
    capabilities.provide('sample.unit-limit', { id: 'historyDays', label: 'History kept', unit: 'days' });
    capabilities.provide('sample.unit-limit', { id: 'seats', label: 'Seats' });
    const provided = CapabilityProviderRegistry.providersOf('sample.unit-limit');
    expect(provided.find((p) => p.id === 'historyDays')).toMatchObject({ slug: 'sample-unit-provider', label: 'History kept', unit: 'days' });
    expect(provided.find((p) => p.id === 'seats')).not.toHaveProperty('unit');
  });

  it('keeps the label a provider declares for exactly one, so a consumer can say "1 seat"', () => {
    const plugin = { manifest: { slug: 'sample-one-provider', namespace: 'org.sample' } } as any;
    const security = { hasCapability: () => true, handleViolation: () => undefined };
    const { capabilities } = PluginEventsCapabilities.build(plugin, {} as any, security, { warn: () => undefined } as any, () => undefined, () => undefined);
    capabilities.provide('sample.one-limit', { id: 'seats', label: 'Seats', labelOne: 'Seat' });
    capabilities.provide('sample.one-limit', { id: 'rooms', label: 'Rooms' });
    const provided = CapabilityProviderRegistry.providersOf('sample.one-limit');
    expect(provided.find((p) => p.id === 'seats')).toMatchObject({ label: 'Seats', labelOne: 'Seat' });
    expect(provided.find((p) => p.id === 'rooms')).not.toHaveProperty('labelOne');
  });

  it('keeps the words a provider gives in each language, and drops what is not text under a language code', () => {
    const plugin = { manifest: { slug: 'sample-words-provider', namespace: 'org.sample' } } as any;
    const security = { hasCapability: () => true, handleViolation: () => undefined };
    const { capabilities } = PluginEventsCapabilities.build(plugin, {} as any, security, { warn: () => undefined } as any, () => undefined, () => undefined);
    capabilities.provide('sample.words-limit', { id: 'seats', label: 'Seats', labels: { en: 'Seats', de: 'Plätze', 'not a code': 'x', fr: 7 } as any, labelsOne: { de: 'Platz' } });
    capabilities.provide('sample.words-limit', { id: 'rooms', label: 'Rooms', labels: {} });
    const provided = CapabilityProviderRegistry.providersOf('sample.words-limit');
    expect(provided.find((p) => p.id === 'seats')).toMatchObject({ labels: { en: 'Seats', de: 'Plätze' }, labelsOne: { de: 'Platz' } });
    expect(provided.find((p) => p.id === 'seats')?.labels).not.toHaveProperty('fr');
    expect(provided.find((p) => p.id === 'rooms')).not.toHaveProperty('labels');
  });
});
