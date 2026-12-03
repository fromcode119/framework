import { PluginOwners, PluginTenantAccess, SystemConstants, TenantMode } from '@fromcode119/core';
import { PluginSiteOfferController } from '@api/controllers/plugins/plugin-site-offer-controller';

/**
 * A site sees and switches only its OWN uploaded plugins. Which platform plugins a site has is the
 * platform's to assign, so a site is never shown, and can never switch on, the others.
 */
describe('a site\'s own plugins', () => {
  afterEach(() => { TenantMode.reset(); PluginTenantAccess.reset(); PluginOwners.forget('guestbook'); });
  const multiTenant = () => TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });

  /** `_system_meta` and `_system_tenant_plugins` in memory, as the raw manager would answer them. */
  const database = () => {
    const meta = new Map<string, string>();
    const sitePlugins: Array<Record<string, any>> = [];
    const db: any = {
      withPlatformAdmin: (fn: () => unknown) => fn(),
      findOne: async (table: string, where: any) => table === SystemConstants.TABLE.META
        ? (meta.has(where.key) ? { key: where.key, value: meta.get(where.key) } : null)
        : sitePlugins.find((row) => row.tenant_id === where.tenant_id && row.plugin_slug === where.plugin_slug) ?? null,
      find: async (_table: string, query: any) => sitePlugins.filter((row) => row.tenant_id === query?.where?.tenant_id),
      insert: async (table: string, row: any) => { if (table === SystemConstants.TABLE.META) meta.set(row.key, row.value); else sitePlugins.push({ ...row }); },
      update: async (table: string, where: any, patch: any) => {
        if (table === SystemConstants.TABLE.META) { meta.set(where.key, patch.value); return; }
        Object.assign(sitePlugins.find((row) => row.tenant_id === where.tenant_id && row.plugin_slug === where.plugin_slug) ?? {}, patch);
      },
    };
    return { db, meta, sitePlugins };
  };
  let materialized = 0;
  const managerWith = (db: any, plugins: Record<string, string>) => ({
    db,
    materializeDefaultPages: async () => { materialized += 1; },
    consentSummary: () => null,
    plugins: new Map(Object.entries(plugins).map(([slug, state]) => [slug, { state, manifest: { slug, name: slug.toUpperCase(), version: '1.0.0', description: `${slug} plugin` } }])),
  } as any);
  const request = (tenantId: string | null, slug = '', body: Record<string, unknown> = {}) => ({ params: { slug }, body, query: {}, ...(tenantId ? { tenantId } : {}) } as any);
  const response = () => {
    const res: any = { statusCode: 200, body: undefined };
    res.status = (code: number) => { res.statusCode = code; return res; };
    res.json = (payload: unknown) => { res.body = payload; return res; };
    return res;
  };

  it('shows a site none of the platform\'s plugins, only its own', async () => {
    multiTenant();
    PluginOwners.record('guestbook', 'site-a');
    const { db } = database();
    const controller = new PluginSiteOfferController(managerWith(db, { guestbook: 'active', forms: 'active' }));
    const mine = response();
    await controller.offered(request('site-a'), mine);
    expect(mine.body).toEqual({ own: [expect.objectContaining({ slug: 'guestbook', enabledHere: false })] });
    const theirs = response();
    await controller.offered(request('site-b'), theirs);
    expect(theirs.body).toEqual({ own: [] });
  });

  it('lets a site switch its own plugin on and off, for itself only', async () => {
    multiTenant();
    PluginOwners.record('guestbook', 'site-a');
    const { db, sitePlugins } = database();
    const controller = new PluginSiteOfferController(managerWith(db, { guestbook: 'active' }));

    materialized = 0;
    const on = response();
    await controller.setForSite(request('site-a', 'guestbook', { enabled: true }), on);
    expect(on.body).toEqual({ success: true, enabled: true });
    expect(materialized).toBe(1);
    expect(sitePlugins).toEqual([expect.objectContaining({ tenant_id: 'site-a', plugin_slug: 'guestbook', state: 'active' })]);

    await controller.setForSite(request('site-a', 'guestbook', { enabled: false }), response());
    expect(sitePlugins[0].state).toBe('inactive');

    const other = response();
    await controller.setForSite(request('site-b', 'guestbook', { enabled: true }), other);
    expect(other.statusCode).toBe(403);
  });

  it('refuses a platform plugin, and a request with no site', async () => {
    multiTenant();
    const { db, sitePlugins } = database();
    const controller = new PluginSiteOfferController(managerWith(db, { forms: 'active' }));
    const platformPlugin = response();
    await controller.setForSite(request('site-a', 'forms', { enabled: true }), platformPlugin);
    expect(platformPlugin.statusCode).toBe(403);
    const noSite = response();
    await controller.setForSite(request(null, 'forms', { enabled: true }), noSite);
    expect(noSite.statusCode).toBe(400);
    expect(sitePlugins).toEqual([]);
  });
});
