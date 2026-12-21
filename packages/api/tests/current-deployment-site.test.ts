import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformSettingsService, SystemConstants } from '@fromcode119/core';
import { CurrentDeploymentSite } from '@api/services/tenants/current-deployment-site';

/** The site a single-site deployment becomes is read from its own settings, never typed in again. */

const settings = (values: Record<string, string | null>) =>
  vi.spyOn(PlatformSettingsService, 'getSetting').mockImplementation(async (key: string) => values[key] ?? null);
const table = (name: string) => ({ name, hasTenantColumn: true } as any);
const db = (unassigned: Record<string, number>, aliases: string | null = null) => ({ queryRaw: vi.fn(async () => (aliases === null ? [] : [{ value: aliases }])), tenantIsolation: { countUnassigned: vi.fn(async (name: string) => unassigned[name] ?? 0) } } as any);

afterEach(() => vi.restoreAllMocks());

describe('CurrentDeploymentSite', () => {
  it('takes the storefront host, keeps the aliases, stays open and keeps sending', async () => {
    settings({
      [SystemConstants.META_KEY.FRONTEND_URL]: 'https://shop.example.com',
      [SystemConstants.META_KEY.SITE_ENVIRONMENT]: 'production',
      [SystemConstants.META_KEY.SITE_SEARCH_INDEXING]: 'true',
    });
    const identity = await new CurrentDeploymentSite(db({ products: 3 }, '["shop.example.com","www.shop.example.com"]')).identity([table('products')]);
    expect(identity).toMatchObject({
      slug: 'shop-example', primaryHost: 'shop.example.com', hostAliases: ['www.shop.example.com'],
      visibility: 'public', environment: 'production', consolePath: '', kind: 'site',
    });
  });

  it('a storefront kept out of search engines stays unlisted, never private', async () => {
    settings({ [SystemConstants.META_KEY.FRONTEND_URL]: 'https://shop.example.com', [SystemConstants.META_KEY.SITE_SEARCH_INDEXING]: 'false' });
    const identity = await new CurrentDeploymentSite(db({ pages: 1 })).identity([table('pages')]);
    expect(identity?.visibility).toBe('unlisted');
  });

  it('nothing to keep when the deployment has no storefront or no content', async () => {
    settings({ [SystemConstants.META_KEY.FRONTEND_URL]: '' });
    expect(await new CurrentDeploymentSite(db({ pages: 1 })).identity([table('pages')])).toBeNull();
    vi.restoreAllMocks();
    settings({ [SystemConstants.META_KEY.FRONTEND_URL]: 'https://shop.example.com' });
    expect(await new CurrentDeploymentSite(db({})).identity([table('pages'), table(SystemConstants.TABLE.META)])).toBeNull();
  });

  it('names the site after its host', () => {
    expect(CurrentDeploymentSite.slugOf('www.think-in-pink.com')).toBe('think-in-pink');
    expect(CurrentDeploymentSite.slugOf('localhost')).toBe('localhost');
  });
});
