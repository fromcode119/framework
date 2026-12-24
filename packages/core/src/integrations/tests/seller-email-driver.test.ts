import { describe, expect, it } from 'vitest';
import { IntegrationManager } from '@core/integrations/integration-manager';
import { RequestContextUtils } from '@core/context/request-context';
import { SystemConstants } from '@core/constants/system.constants';
import { UnconfiguredTenantEmailDriver } from '@core/integrations/unconfigured-tenant-email-driver';

/** A sold workspace has no mail of its own, and used to refuse every message its site and its owner sent. */
class SoldMailFixture {
  static sent: string[] = [];

  static async driver(plan: boolean): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const values: Record<string, unknown> = {
      'workspace:workspace_sale': JSON.stringify({ sellerSiteId: 'seller', ownerUserId: '1' }),
      ...(plan ? { 'workspace:workspace_plan': JSON.stringify({ plan: { slug: 'site', name: 'Site' }, limits: {} }) } : {}),
      [`seller:${SystemConstants.META_KEY.EMAIL_PLATFORM_FALLBACK}`]: 'true',
    };
    // As live: the connection knows its site, while the request's context does not name one yet.
    let bound = 'workspace';
    const read = (key?: string) => { const value = values[`${bound}:${key}`]; return value === undefined ? null : { value }; };
    const sites = ['seller', 'workspace'].map((id) => ({ id, slug: id, state: 'active', environment: 'production', primary_host: `${id}.example.test` }));
    const db = { find: async () => sites, findOne: async (_table: string, where: { key?: string }) => read(where?.key), withTenant: async (id: string, work: () => unknown) => { const before = bound; bound = id; try { return await work(); } finally { bound = before; } } };
    const manager = new IntegrationManager(db as any, '/tmp', { info() {}, warn() {}, error() {}, debug() {} } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    const platform = { send: async () => { SoldMailFixture.sent.push(String(RequestContextUtils.getTenantId())); } };
    (manager as any).coreRefresh.refreshEmail = async () => (bound // eslint-disable-line @typescript-eslint/no-explicit-any
      ? { email: { mock: true }, resolved: { providerKey: 'mock', source: 'default' } }
      : { email: platform, resolved: { providerKey: 'smtp', source: 'stored' } });
    bound = '';
    await manager.refreshEmail();
    bound = 'workspace';
    return ((await (manager as any).tenantResolver.emailFor('workspace')) as any).inner; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}

describe('mail of a sold workspace', () => {
  it('goes out the way the selling site sends its own', async () => {
    const driver = await SoldMailFixture.driver(true);
    await RequestContextUtils.storage.run({ tenantId: 'workspace' }, () => driver.send({ to: 'a@example.test', subject: 'x', text: 'x' }));
    expect(SoldMailFixture.sent).toEqual(['seller']);
  });

  it('is refused once the workspace holds no plan from the site', async () => {
    expect(await SoldMailFixture.driver(false)).toBeInstanceOf(UnconfiguredTenantEmailDriver);
  });
});
