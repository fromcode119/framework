import { describe, expect, it, vi } from 'vitest';
import { PluginInstallationService } from '@core/plugin/services/installation/plugin-installation-service';
import { PluginConsentRequiredError } from '@core/plugin/consent/plugin-consent-required-error';

/** An update that only waits for an admin's approval was reported like one that broke. */
describe('PluginInstallationService.updateAllFromMarketplace — what could not be updated', () => {
  it('marks the one that waits for approval, and only that one', async () => {
    const service = Object.create(PluginInstallationService.prototype) as any;
    const installed = (slug: string) => [slug, { manifest: { slug, version: '1.0.0' } }] as const;
    Object.assign(service, {
      plugins: new Map([installed('asks'), installed('broken')]),
      marketplace: { fetchCatalog: async () => [{ slug: 'asks', version: '1.1.0' }, { slug: 'broken', version: '1.1.0' }] },
      coreVersion: async () => '1.0.0',
      logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
      installOrUpdateFromMarketplace: async (slug: string) => {
        if (slug === 'asks') throw new PluginConsentRequiredError({ slug, version: '1.1.0', entries: [] } as any);
        throw new Error('bad archive');
      },
    });
    const { failed } = await service.updateAllFromMarketplace();
    expect(failed.map((entry: any) => [entry.slug, entry.needsApproval])).toEqual([['asks', true], ['broken', undefined]]);
  });
});
