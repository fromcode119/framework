import { describe, expect, it, vi } from 'vitest';
import { AppearanceManager, PlatformSettingsService, SystemConstants, TenantMode } from '@fromcode119/core';
import { AuthControllerTenantSelection } from '@api/controllers/auth/auth-controller-tenant-selection';

/**
 * Every member of a site wears the site's console, not only its administrators.
 *
 * The admin read a site's `admin_appearance` from `/system/admin/settings`, which needs
 * `system:manage`. A member holding one plugin's screens was refused that read and got the default
 * console. `/auth/tenants/available` now carries the bound scope's appearance.
 */
class MetaStub {
  boundTo: string | null = null;
  constructor(private readonly rowsBySite: Record<string, Record<string, string>>) {}

  async withTenant<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    this.boundTo = tenantId;
    try { return await fn(); } finally { this.boundTo = null; }
  }

  async withPlatformAdmin<T>(fn: () => Promise<T>): Promise<T> { return fn(); }

  async find(_table: string, options: { where: { key: string | { in: string[] } } }): Promise<Array<{ key: string; value: string; tenant_id: string | null }>> {
    const { key } = options.where;
    const rows = await Promise.all((typeof key === 'string' ? [key] : key.in).map((one) => this.findOne(_table, { key: one })));
    return rows.flatMap((row) => (row ? [{ ...row, tenant_id: this.boundTo }] : []));
  }

  async findOne(_table: string, where: { key: string }): Promise<{ key: string; value: string } | null> {
    const rows = this.boundTo ? this.rowsBySite[this.boundTo] ?? {} : this.rowsBySite.platform ?? {};
    return where.key in rows ? { key: where.key, value: rows[where.key] } : null;
  }
}

class AppearanceProbe extends AuthControllerTenantSelection {
  read(tenant: { id: string; kind: string; appearance: string }) { return this.boundAppearance(tenant); }
  shadows(tenant: { id: string; kind: string }) { return this.boundShadows(tenant); }
  brand(appearance: string) { return this.boundBrand(appearance); }
  owner(key: string, siteId: string | null, inherits?: boolean) { return this.readOwnerMetaValue(key, siteId, inherits); }
}

const installed = (items: Array<Record<string, unknown>>) =>
  vi.spyOn(AppearanceManager.prototype, 'list').mockReturnValue(items as any);

const KEY = SystemConstants.META_KEY.ADMIN_APPEARANCE;
const SHADOWS = SystemConstants.META_KEY.ADMIN_SHADOWS;
const SOLD = SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET;
const db = new MetaStub({ platform: { [KEY]: 'platform-brand', [SHADOWS]: 'false' }, rb: { [KEY]: 'acme', [SHADOWS]: 'false' }, bare: {},
  'seller-off': { [KEY]: '', [SOLD]: 'acme' }, 'seller-other': { [KEY]: 'other', [SOLD]: 'acme' },
  ws: { workspace_sale: JSON.stringify({ sellerSiteId: 'seller-off', ownerUserId: '7' }) },
  'sold-site': { [KEY]: 'pro', workspace_sale: JSON.stringify({ sellerSiteId: 'seller-off', ownerUserId: '7' }) } });
const probe = new AppearanceProbe({ db, hooks: { call: vi.fn() } } as any, {} as any);

describe("a setting as the owner of a host sees it", () => {
  const LOCALE = SystemConstants.META_KEY.ADMIN_DEFAULT_LOCALE;
  const reader = new AppearanceProbe({ db: new MetaStub({ platform: { [LOCALE]: 'en' }, berlin: { [LOCALE]: 'de' }, bare: {} }), hooks: { call: vi.fn() } } as any, {} as any);

  it("is the site's own row, which only a connection bound to it can see", async () => {
    expect(await reader.owner(LOCALE, 'berlin')).toBe('de');
  });

  it("is the platform's where the site has none, or '' when it does not inherit", async () => {
    expect(await reader.owner(LOCALE, 'bare')).toBe('en');
    expect(await reader.owner(LOCALE, 'bare', false)).toBe('');
    expect(await reader.owner(LOCALE, null)).toBe('en');
  });
});

describe('the appearance of the bound scope', () => {
  it("is a site's own admin_appearance setting, read on that site's scope", async () => {
    expect(await probe.read({ id: 'rb', kind: 'site', appearance: '' })).toBe('acme');
  });

  it("is blank for a site with no setting — never the platform's choice", async () => {
    expect(await probe.read({ id: 'bare', kind: 'site', appearance: '' })).toBe('');
  });

  it("is a workspace's kind lock, with no setting read", async () => {
    expect(await probe.read({ id: 'ws', kind: 'workspace', appearance: 'locked' })).toBe('locked');
  });

  it("carries the site's own admin_shadows, and '' where it has none", async () => {
    expect(await probe.shadows({ id: 'rb', kind: 'site' })).toBe('false');
    expect(await probe.shadows({ id: 'bare', kind: 'site' })).toBe('');
    expect(await probe.shadows({ id: 'ws', kind: 'workspace' })).toBe('');
  });
});

describe('the login on a console host', () => {
  async function hostInfo(tenant: Record<string, unknown>, on: 'workspaceTenant' | 'customerConsoleSite' = 'workspaceTenant', session?: Record<string, unknown>) {
    vi.spyOn(TenantMode, 'isEnabled').mockReturnValue(true);
    vi.spyOn(PlatformSettingsService, 'readFlag').mockResolvedValue(false);
    const json = vi.fn();
    await probe.hostInfo({ [on]: tenant, tenant: session } as any, { json } as any);
    return json.mock.calls[0][0].workspace;
  }

  it("wears a site's own appearance on its console path, not the built-in console", async () => {
    installed([{ slug: 'acme', name: 'Acme', icon: 'mark.png', builtIn: false }]);
    expect(await hostInfo({ id: 'rb', slug: 'rb', kind: { value: 'site' }, appearance: '' })).toEqual({
      id: 'rb', slug: 'rb', name: 'rb', appearance: 'acme',
      brand: { name: 'Acme', icon: '/appearances/acme/ui/mark.png' },
    });
  });

  it("names a site's customers' console by its brand, not by the site's slug", async () => {
    installed([{ slug: 'acme', name: 'Acme', icon: 'mark.png', builtIn: false }]);
    expect((await hostInfo({ id: 'rb', slug: 'rb', kind: { value: 'site' }, appearance: '' }, 'customerConsoleSite')).name).toBe('Acme');
  });

  /**
   * An operator switched the site's OWN console to the built-in one for a minute, and every customer of
   * the product got the platform's bare console at the product's address.
   */
  it("keeps a customers' console on the look the site sells, whatever the site's own console wears", async () => {
    installed([{ slug: 'acme', name: 'Acme', icon: 'mark.png', builtIn: false, workspace: { plugins: [] } }]);
    for (const id of ['seller-off', 'seller-other']) {
      const shown = await hostInfo({ id, slug: id, kind: { value: 'site' }, appearance: '' }, 'customerConsoleSite');
      expect(shown).toMatchObject({ id, name: 'Acme', appearance: 'acme' });
    }
  });

  it("wears the signed-in customer's own workspace on the customers' console", async () => {
    installed([{ slug: 'acme', name: 'Acme', builtIn: false, workspace: { plugins: [] } }, { slug: 'pro', name: 'Pro', builtIn: false }]);
    const site = { id: 'seller-off', slug: 'seller-off', kind: { value: 'site' }, appearance: '' };
    expect(await hostInfo(site, 'customerConsoleSite', { id: 'ws', kind: { value: 'workspace' }, appearance: 'pro' })).toMatchObject({ name: 'Pro', appearance: 'pro' });
  });

  it("wears the signed-in customer's own SITE on the customers' console: its own admin_appearance, set when it was sold", async () => {
    installed([{ slug: 'acme', name: 'Acme', builtIn: false, workspace: { plugins: [] } }, { slug: 'pro', name: 'Pro', builtIn: false }]);
    const site = { id: 'seller-off', slug: 'seller-off', kind: { value: 'site' }, appearance: '' };
    expect(await hostInfo(site, 'customerConsoleSite', { id: 'sold-site', kind: { value: 'site' }, appearance: '' })).toMatchObject({ name: 'Pro', appearance: 'pro' });
  });

  it("does not mistake the selling site's own session for a sold one: it keeps the look its sign-up sells", async () => {
    installed([{ slug: 'acme', name: 'Acme', builtIn: false, workspace: { plugins: [] } }]);
    const site = { id: 'seller-off', slug: 'seller-off', kind: { value: 'site' }, appearance: '' };
    expect(await hostInfo(site, 'customerConsoleSite', { id: 'seller-off', kind: { value: 'site' }, appearance: '' })).toMatchObject({ appearance: 'acme' });
  });

  it("leaves the site's own console on the site's own setting, though its sign-up sells another look", async () => {
    installed([{ slug: 'acme', name: 'Acme', builtIn: false, workspace: { plugins: [] } }]);
    expect((await hostInfo({ id: 'seller-off', slug: 'seller-off', kind: { value: 'site' }, appearance: '' })).appearance).toBe('');
  });

  it("wears a workspace's kind lock", async () => {
    expect((await hostInfo({ id: 'ws', slug: 'ws', kind: { value: 'workspace' }, appearance: 'locked' })).appearance).toBe('locked');
  });
});

/**
 * The console's page head is written on the server, before any appearance code runs. It named the
 * platform until the appearance loaded and swapped it, and never swapped the icons at all. The host
 * route now names the worn appearance's own `name` and declared `icon`.
 */
describe('the brand of the bound appearance', () => {
  it("is the installed appearance's name and its icon's admin path", () => {
    installed([{ slug: 'acme', name: 'Acme', icon: 'mark.png', builtIn: false }]);
    expect(probe.brand('acme')).toEqual({ name: 'Acme', icon: '/appearances/acme/ui/mark.png' });
  });

  it('names the appearance with no icon when it declares none', () => {
    installed([{ slug: 'plain', name: 'Plain', builtIn: false }]);
    expect(probe.brand('plain')).toEqual({ name: 'Plain', icon: '' });
  });

  it.each(['../secret.png', 'sub/mark.png', '.hidden'])('refuses an icon that is not a plain file in ui/ (%s)', (icon) => {
    installed([{ slug: 'x', name: 'X', icon, builtIn: false }]);
    expect(probe.brand('x')).toEqual({ name: 'X', icon: '' });
  });

  it("is null for the built-in console, an appearance that is not installed, and no appearance — the platform's own identity stays", () => {
    installed([{ slug: 'default', name: 'Default', builtIn: true }]);
    expect(probe.brand('default')).toBeNull();
    expect(probe.brand('gone')).toBeNull();
    expect(probe.brand('')).toBeNull();
  });
});
