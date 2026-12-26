import { AppearanceManager, PlatformCountryUtils, PluginTenantStateService, SystemConstants, TenantKind, TenantThemeStateService } from '@fromcode119/core';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';
import { TenantSiteSettings } from '@api/services/tenants/tenant-site-settings';
import { SiteSupport } from '@api/services/tenants/site-support';

/**
 * A preset that sells SITES creates a site through the same path as an operator making one by hand:
 * the theme is the preset's, the row carries no appearance (a site's console look is the per-site
 * `admin_appearance` setting), and a preset of the other kind is refused.
 */

const APPEARANCE_KEY = SystemConstants.META_KEY.ADMIN_APPEARANCE;

function buildService() {
  // Settings per site: the one being made, and the seller whose country and languages it may inherit.
  const sites = new Map<string, Map<string, string>>();
  let current = '';
  const metaOf = (id: string) => { if (!sites.has(id)) sites.set(id, new Map()); return sites.get(id)!; };
  const meta = metaOf('acme');
  metaOf('ws');
  const db: any = {
    withTenant: vi.fn(async (id: string, fn: () => Promise<unknown>) => { const before = current; current = id; try { return await fn(); } finally { current = before; } }),
    findOne: vi.fn(async (_t: string, where: any) => (metaOf(current).has(where.key) ? { key: where.key, value: metaOf(current).get(where.key) } : null)),
    update: vi.fn(async (_t: string, where: any, patch: any) => { metaOf(current).set(where.key, patch.value); return true; }),
    insert: vi.fn(async (_t: string, row: any) => { metaOf(current).set(row.key, row.value); return true; }),
    find: vi.fn(async () => []),
    dialect: 'postgres',
  };
  const manager: any = { db, schemaDb: db, registeredCollections: new Map(), getPlugins: () => [{ manifest: { slug: 'shop-plugin', version: '1' }, state: 'active' }], hooks: { on: vi.fn(), emit: vi.fn() } };
  const service = new TenantAdminService(manager, { getThemes: () => [{ slug: 'bloom', name: 'Bloom', version: '1' }] } as any, '/tmp/uploads-under-test');

  const created: any[] = [];
  (service as any).adoptCurrentDeployment = vi.fn(async () => null);
  (service as any).registry = { create: vi.fn(async (identity: any) => { created.push(identity); return { id: identity.slug, slug: identity.slug, kind: identity.kind, appearance: identity.appearance, hosts: () => identity.hosts }; }) };
  (service as any).materializePages = vi.fn(async () => ({}));
  (service as any).addMember = vi.fn(async () => undefined);
  (service as any).record = vi.fn();
  (service as any).gateway = { notify: vi.fn() };
  (service as any).summarize = (tenant: any) => ({ tenant, withCreation: () => ({ tenant }) });

  vi.spyOn(SiteSupport, 'assert').mockImplementation(() => undefined);
  const activate = vi.spyOn(TenantThemeStateService.prototype, 'activate').mockResolvedValue(undefined as never);
  const enable = vi.spyOn(PluginTenantStateService.prototype, 'enable').mockResolvedValue(undefined as never);
  vi.spyOn(AppearanceManager.prototype, 'list').mockReturnValue([
    { slug: 'default', name: 'Default', version: '', builtIn: true },
    { slug: 'shopfront', name: 'Shopfront', version: '1', builtIn: false, workspace: { plugins: ['shop-plugin'], kind: TenantKind.SITE, theme: 'bloom' } },
    { slug: 'console', name: 'Console', version: '1', builtIn: false, workspace: { plugins: ['shop-plugin'], kind: TenantKind.WORKSPACE } },
  ] as any);
  return { service, meta, created, activate, enable, manager, metaOf };
}

afterEach(() => vi.restoreAllMocks());

describe('creating a site from a preset that sells sites', () => {
  it('runs what the caller records once the site and its members exist, before its content is made', async () => {
    const { service } = buildService();
    const order: string[] = [];
    (service as any).addMember = vi.fn(async () => { order.push('member'); });
    (service as any).materializePages = vi.fn(async () => { order.push('content'); return {}; });
    await service.create({ slug: 'acme', primaryHost: 'acme.example.com', kind: 'site', preset: 'shopfront', adminEmail: 'a@b.test' }, { id: 'u' }, '7', async (id) => { order.push(`record:${id}`); });
    expect(order).toEqual(['member', 'record:acme', 'content']);
  });

  it('copies the seller\'s country and languages that are set, and nothing it left blank', async () => {
    const { manager, metaOf } = buildService();
    metaOf('seller').set(PlatformCountryUtils.SETTING_KEY, 'IE');
    metaOf('seller').set(PlatformCountryUtils.LANGUAGE_KEYS[1], 'en');
    metaOf('seller').set(SystemConstants.META_KEY.ADMIN_DEFAULT_LOCALE, 'en');
    await new TenantSiteSettings(manager.db).inheritLocale('acme', 'seller');
    expect(metaOf('acme').get(PlatformCountryUtils.SETTING_KEY)).toBe('IE');
    expect(metaOf('acme').get(PlatformCountryUtils.LANGUAGE_KEYS[1])).toBe('en');
    expect(metaOf('acme').get(SystemConstants.META_KEY.ADMIN_DEFAULT_LOCALE)).toBe('en');
    expect(metaOf('acme').has(PlatformCountryUtils.LANGUAGE_KEYS[0])).toBe(false);
  });

  it('makes a site with the preset\'s theme and plugins, and sets its console look as the per-site setting', async () => {
    const { service, meta, created, activate, enable } = buildService();

    await service.create({ slug: 'acme', primaryHost: 'acme.example.com', kind: 'site', preset: 'shopfront', theme: 'bloom', adminEmail: 'a@b.test' }, { id: 'u' }, '7');

    expect(created[0].kind).toBe(TenantKind.SITE);
    expect(created[0].appearance).toBe('');
    expect(created[0].primaryHost).toBe('acme.example.com');
    expect(activate).toHaveBeenCalledWith('acme', 'bloom');
    expect(enable).toHaveBeenCalledWith('acme', 'shop-plugin');
    expect(meta.get(APPEARANCE_KEY)).toBe('shopfront');
    expect((service as any).addMember).toHaveBeenCalledWith('acme', 'a@b.test', ['admin'], '7');
    expect((service as any).materializePages).toHaveBeenCalledWith('acme', { seedTheme: true });
  });

  it('takes the preset\'s theme when none is passed', async () => {
    const { service, activate } = buildService();
    await service.create({ slug: 'acme', primaryHost: 'acme.example.com', kind: 'site', preset: 'shopfront' }, { id: 'u' });
    expect(activate).toHaveBeenCalledWith('acme', 'bloom');
  });

  it('refuses a site made from a workspace preset, and a workspace made from a site preset', async () => {
    const { service, created } = buildService();
    await expect(service.create({ slug: 'acme', primaryHost: 'acme.example.com', kind: 'site', preset: 'console' }, { id: 'u' })).rejects.toThrow(/creates a workspace, not a site/);
    await expect(service.create({ slug: 'acme', primaryHost: 'acme.example.com', kind: 'workspace', preset: 'shopfront' }, { id: 'u' })).rejects.toThrow(/creates a site, not a workspace/);
    expect(created).toEqual([]);
  });

  it('leaves a workspace preset as it was: the appearance goes on the row, no theme, no per-site setting', async () => {
    const { service, meta, created, activate } = buildService();
    await service.create({ slug: 'ws', primaryHost: 'ws.example.com', kind: 'workspace', preset: 'console' }, { id: 'u' });
    expect(created[0].appearance).toBe('console');
    expect(activate).not.toHaveBeenCalled();
    expect(meta.has(APPEARANCE_KEY)).toBe(false);
  });

  it('refuses a preset whose theme is not installed, before creating anything', async () => {
    const { service, created } = buildService();
    (service as any).themeManager = { getThemes: () => [] };
    await expect(service.create({ slug: 'acme', primaryHost: 'acme.example.com', kind: 'site', preset: 'shopfront' }, { id: 'u' })).rejects.toThrow(/Theme "bloom".*not installed/);
    expect(created).toEqual([]);
  });
});
