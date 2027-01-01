import { SystemConstants, TenantIdentity, TenantKind, TenantKindPreset, TenantRegistryService, WorkspaceSale } from '@fromcode119/core';
import { TenantSiteSettings } from '@api/services/tenants/tenant-site-settings';
import { SelfServeWorkspaceService } from '@api/services/tenants/self-serve-workspace-service';
import { TenantSignupWorkspace } from '@api/services/tenants/tenant-signup-workspace';
import { PendingSignupWorkspace } from '@api/services/tenants/pending-signup-workspace';

/**
 * Sign-up that also creates the person their own workspace.
 *
 * Pinned here: what address a workspace gets from the words a person typed, that it never takes an
 * address another tenant answers on, that a preset with no domain makes workspaces with no address of
 * their own, and that such a setting is refused on a site with no console to open them in.
 */

const PRESETS = [
  new TenantKindPreset('acme', 'Acme', '', ['acme-plugin'], 'acme'),
  new TenantKindPreset('shopfront', 'Shopfront', '', ['shop-plugin'], 'shopfront', TenantKind.SITE, 'bloom'),
];

describe('TenantSignupWorkspace.parse', () => {
  it('is off when both are blank', () => {
    const value = TenantSignupWorkspace.parse({ preset: '', domain: '' }, PRESETS);
    expect(value.enabled).toBe(false);
  });

  it('keeps a known preset and a bare domain', () => {
    const value = TenantSignupWorkspace.parse({ preset: 'acme', domain: 'Example.com' }, PRESETS);
    expect(value.toJSON()).toEqual({ preset: 'acme', domain: 'example.com', held: false, readyHours: 0, closes: false, daysOff: [], archiveDays: 0 });
    expect(value.enabled).toBe(true);
  });

  it('refuses a domain with no preset', () => {
    expect(() => TenantSignupWorkspace.parse({ preset: '', domain: 'example.com' }, PRESETS)).toThrow(/preset/);
  });

  it('refuses a preset that sells sites without a domain: a sold site must have its own address', () => {
    expect(() => TenantSignupWorkspace.parse({ preset: 'shopfront', domain: '' }, PRESETS)).toThrow(/needs a domain/);
    const value = TenantSignupWorkspace.parse({ preset: 'shopfront', domain: 'example.com' }, PRESETS);
    expect(value.toJSON()).toEqual({ preset: 'shopfront', domain: 'example.com', held: false, readyHours: 0, closes: false, daysOff: [], archiveDays: 0 });
    expect(value.withoutOwnHost).toBe(false);
  });

  it('turns a preset with no domain into workspaces with no address of their own', () => {
    const value = TenantSignupWorkspace.parse({ preset: 'acme', domain: '' }, PRESETS);
    expect(value.enabled).toBe(true);
    expect(value.withoutOwnHost).toBe(true);
    expect(TenantSignupWorkspace.parse({ preset: 'acme', domain: 'example.com' }, PRESETS).withoutOwnHost).toBe(false);
  });

  it('needs a console for customers on the site when the workspaces have no address', () => {
    const site = (roles: Record<string, string>) => TenantIdentity.from({ slug: 'shop', primaryHost: 'shop.example.com', hostAliases: ['app.shop.example.com'], kind: 'site', hostRoles: roles });
    const noDomain = TenantSignupWorkspace.parse({ preset: 'acme', domain: '' }, PRESETS);
    expect(() => noDomain.assertOpenableOn(site({}))).toThrow(/console for its customers/);
    expect(() => noDomain.assertOpenableOn(site({ 'app.shop.example.com': 'customer-console' }))).not.toThrow();
    expect(() => TenantSignupWorkspace.parse({ preset: 'acme', domain: 'example.com' }, PRESETS).assertOpenableOn(site({}))).not.toThrow();
  });

  it('refuses a preset nothing installed declares, and a domain with a scheme', () => {
    expect(() => TenantSignupWorkspace.parse({ preset: 'nope', domain: 'example.com' }, PRESETS)).toThrow(/Unknown workspace preset/);
    expect(() => TenantSignupWorkspace.parse({ preset: 'acme', domain: 'https://example.com' }, PRESETS)).toThrow(/bare hostname/);
  });

  it('holds a sold site back from its buyer only when the preset sells a site', () => {
    expect(TenantSignupWorkspace.parse({ preset: 'shopfront', domain: 'example.com', held: true }, PRESETS).held).toBe(true);
    expect(TenantSignupWorkspace.parse({ preset: 'acme', domain: 'example.com', held: true }, PRESETS).held).toBe(false);
  });

  it('reads and writes the two site settings on the site\'s own scope', async () => {
    const meta = new Map<string, string>();
    const scopes: string[] = [];
    const db: any = {
      withTenant: async (id: string, fn: () => Promise<unknown>) => { scopes.push(id); return fn(); },
      findOne: async (_t: string, where: any) => (meta.has(where.key) ? { key: where.key, value: meta.get(where.key) } : null),
      find: async (_t: string, options: any) => options.where.key.in.filter((key: string) => meta.has(key)).map((key: string) => ({ key, value: meta.get(key) })),
      update: async (_t: string, where: any, patch: any) => { meta.set(where.key, patch.value); },
      insert: async (_t: string, row: any) => { meta.set(row.key, row.value); },
    };
    await TenantSignupWorkspace.parse({ preset: 'acme', domain: 'example.com' }, PRESETS).write(db, 'site-a');
    expect(meta.get(SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET)).toBe('acme');
    expect(meta.get(SystemConstants.META_KEY.SIGNUP_WORKSPACE_DOMAIN)).toBe('example.com');
    expect((await TenantSignupWorkspace.read(db, 'site-a')).toJSON()).toEqual({ preset: 'acme', domain: 'example.com', held: false, readyHours: 0, closes: false, daysOff: [], archiveDays: 0 });
    expect(new Set(scopes)).toEqual(new Set(['site-a']));
  });
});

describe('SelfServeWorkspaceService.provision', () => {
  afterEach(() => vi.restoreAllMocks());

  function service(domain: string, consoleHosts: string[], preset = 'acme', held = false) {
    vi.spyOn(TenantSignupWorkspace, 'read').mockResolvedValue(TenantSignupWorkspace.parse({ preset, domain, held }, PRESETS));
    vi.spyOn(TenantRegistryService.prototype, 'list').mockResolvedValue([]);
    vi.spyOn(TenantRegistryService.prototype, 'get').mockResolvedValue({ customerConsoleHosts: () => consoleHosts } as any);
    const sales: WorkspaceSale[] = [];
    vi.spyOn(WorkspaceSale.prototype, 'write').mockImplementation(async function (this: WorkspaceSale) { sales.push(this); });
    // The platform's own rows, read raw: column names, as the membership table stores them.
    const db: any = { withPlatformAdmin: (fn: () => unknown) => fn(), find: async () => [{ tenant_id: 'acme', user_id: '41' }] };
    // The real create runs `beforeContent` before the theme seeds; the stand-in does the same and notes what was recorded by then.
    const recordedBeforeSeed: string[] = [];
    const tenants: any = {
      create: vi.fn(async (input: any, _actor: unknown, _owner: unknown, beforeContent?: (id: string) => Promise<void>) => {
        await beforeContent?.(input.slug);
        recordedBeforeSeed.push(`sales:${sales.length}`);
        return { tenant: { id: input.slug } };
      }),
      preset: (id: string) => PRESETS.find((entry) => entry.id === id),
    };
    const inherit = vi.spyOn(TenantSiteSettings.prototype, 'inheritLocale').mockResolvedValue(undefined);
    const write = vi.spyOn(TenantSiteSettings.prototype, 'write').mockResolvedValue(undefined);
    return { workspaces: new SelfServeWorkspaceService(tenants, { db } as any), tenants, sales, inherit, write, recordedBeforeSeed };
  }

  it('records the account that holds the new workspace as its owner', async () => {
    const { workspaces, sales } = service('', ['app.shop.test']);
    await workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' });
    expect(sales.map((sale) => [sale.sellerSiteId, sale.ownerUserId, sale.buyerUserId])).toEqual([['shop', '41', '7']]);
  });

  it('gives a workspace with no domain no address and opens it in the console for customers', async () => {
    const { workspaces, tenants } = service('', ['app.shop.test']);
    expect(await workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' })).toEqual({ slug: 'acme', host: 'app.shop.test', siteHost: '', siteHeld: false, readyAt: '' });
    expect(tenants.create.mock.calls[0][0].primaryHost).toBe('');
  });

  it('creates a workspace kind with no theme for a workspace preset', async () => {
    const { workspaces, tenants } = service('example.com', ['app.shop.test']);
    await workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' });
    expect(tenants.create.mock.calls[0][0]).toEqual({ slug: 'acme', primaryHost: 'acme.example.com', kind: 'workspace', preset: 'acme', adminEmail: 'a@b.test' });
  });

  it('creates a site with the preset\'s theme at <label>.<domain>, and records the sale like a workspace\'s', async () => {
    const { workspaces, tenants, sales } = service('example.com', ['app.shop.test'], 'shopfront');
    expect(await workspaces.provision({ siteId: 'shop', name: 'Acme Studio', email: 'a@b.test', userId: '7' })).toEqual({ slug: 'acme-studio', host: 'app.shop.test', siteHost: 'acme-studio.example.com', siteHeld: false, readyAt: '' });
    expect(tenants.create.mock.calls[0][0]).toEqual({ slug: 'acme-studio', primaryHost: 'acme-studio.example.com', kind: 'site', preset: 'shopfront', adminEmail: 'a@b.test', theme: 'bloom' });
    expect(sales.map((sale) => [sale.sellerSiteId, sale.ownerUserId, sale.buyerUserId])).toEqual([['shop', '41', '7']]);
  });

  it('records the sale, the given name and the seller\'s country on a sold site before its theme seeds it', async () => {
    const { workspaces, inherit, write, recordedBeforeSeed } = service('example.com', ['app.shop.test'], 'shopfront');
    await workspaces.provision({ siteId: 'shop', name: ' Acme Studio ', email: 'a@b.test', userId: '7' });
    expect(recordedBeforeSeed).toEqual(['sales:1']);
    expect(inherit).toHaveBeenCalledWith('acme-studio', 'shop');
    expect(write).toHaveBeenCalledWith('acme-studio', SystemConstants.META_KEY.SITE_NAME, 'Acme Studio');
  });

  it('gives a workspace no site settings: it has no storefront to seed', async () => {
    const { workspaces, inherit, write } = service('example.com', ['app.shop.test']);
    await workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' });
    expect(inherit).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('opens a sold site on its own address when its seller has no customers\' console', async () => {
    const { workspaces } = service('example.com', [], 'shopfront');
    expect(await workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' })).toEqual({ slug: 'acme', host: 'acme.example.com', siteHost: 'acme.example.com', siteHeld: false, readyAt: '' });
  });

  it('says a sold site is still closed when the offer builds it first, and never says so of a workspace', async () => {
    const site = await service('example.com', ['app.shop.test'], 'shopfront', true).workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' });
    expect(site?.siteHeld).toBe(true);
    vi.restoreAllMocks();
    const workspace = await service('example.com', ['app.shop.test'], 'acme', true).workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' });
    expect(workspace?.siteHeld).toBe(false);
  });

  it('says at sign-up the address the site will get, skipping one already taken', async () => {
    const { workspaces } = service('example.com', ['app.shop.test'], 'shopfront');
    vi.spyOn(TenantRegistryService.prototype, 'list').mockResolvedValue([{ slug: 'acme', hosts: () => ['acme.example.com'] }] as any);
    expect(await workspaces.addressFor('shop', 'Acme', 'a@b.test')).toBe('acme-2.example.com');
  });

  it('says no address when the offer has no domain', async () => {
    const { workspaces } = service('', ['app.shop.test']);
    expect(await workspaces.addressFor('shop', 'Acme', 'a@b.test')).toBe('');
  });

  it('creates nothing when the offer\'s preset is no longer installed', async () => {
    const { workspaces, tenants } = service('example.com', ['app.shop.test']);
    tenants.preset = () => undefined;
    await expect(workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' })).rejects.toThrow(/not installed/);
    expect(tenants.create).not.toHaveBeenCalled();
  });

  it('creates nothing when the workspace could be opened nowhere', async () => {
    const { workspaces, tenants } = service('', []);
    await expect(workspaces.provision({ siteId: 'shop', name: 'Acme', email: 'a@b.test', userId: '7' })).rejects.toThrow(/no console/);
    expect(tenants.create).not.toHaveBeenCalled();
  });
});

describe('SelfServeWorkspaceService labels', () => {
  const none = { slugs: new Set<string>(), hosts: new Set<string>() };

  it('takes the label from the name the person typed', () => {
    expect(SelfServeWorkspaceService.baseLabel('Acme Studio', 'owner@mail.test')).toBe('acme-studio');
  });

  it('spells a name in another alphabet in latin letters', () => {
    expect(SelfServeWorkspaceService.baseLabel('Покриви Иванов', 'owner@mail.test')).toBe('pokrivi-ivanov');
  });

  it('sees a reserved word written in styled letters', () => {
    expect(SelfServeWorkspaceService.baseLabel('\u{1D400}dmin', 'owner@mail.test')).toBe('admin');
    expect(SelfServeWorkspaceService.freeLabel('admin', 'site.test', none)).not.toBe('admin');
  });

  it('falls back to the email when nothing of the name can stand in an address', () => {
    expect(SelfServeWorkspaceService.baseLabel('★★★', 'portal88@mail.test')).toBe('portal88');
  });

  it('never yields an empty label', () => {
    expect(SelfServeWorkspaceService.baseLabel('!!!', '@@@')).toBe('workspace');
  });

  it('with no domain, checks the label only against slugs', () => {
    const taken = { slugs: new Set(['acme']), hosts: new Set(['acme-2.example.com']) };
    expect(SelfServeWorkspaceService.freeLabel('acme', '', taken)).toBe('acme-2');
  });

  it('skips a label another tenant uses as a slug or a host, and reserved names', () => {
    const taken = { slugs: new Set(['acme']), hosts: new Set(['acme-2.example.com']) };
    expect(SelfServeWorkspaceService.freeLabel('acme', 'example.com', taken)).toBe('acme-3');
    expect(SelfServeWorkspaceService.freeLabel('www', 'example.com', none)).toBe('www-2');
    expect(SelfServeWorkspaceService.freeLabel('fresh', 'example.com', none)).toBe('fresh');
  });
});

describe('the pending sign-up workspace is created once', () => {
  const request = { host: 'shop.example.com', proto: 'https' };

  function race(count: number, provision: () => Promise<any>) {
    const meta = new Map<string, string>([[PendingSignupWorkspace.key(7), JSON.stringify({ siteId: 's1', name: 'Acme' })]]);
    const store = {
      get: async (key: string) => meta.get(key) ?? null,
      put: async (key: string, value: string) => { meta.set(key, value); },
      remove: async (key: string) => { meta.delete(key); },
      // Conditional: changes the row only while it still holds the value the caller read.
      swap: async (key: string, from: string, to: string) => {
        await Promise.resolve();
        if (meta.get(key) !== from) return false;
        meta.set(key, to);
        return true;
      },
    };
    const workspaces: any = { provision: vi.fn(provision) };
    const manager: any = { hooks: { emit: vi.fn() }, writeLog: vi.fn(async () => undefined) };
    const pending = new PendingSignupWorkspace(workspaces, store, manager);
    return Promise.all(Array.from({ length: count }, () => pending.settle('7', 'a@b.test', request)))
      .then((results) => ({ results, provision: workspaces.provision, meta, manager }));
  }

  it('two requests at once create one workspace, opened on the request\'s scheme', async () => {
    const { results, provision, meta, manager } = await race(2, async () => ({ slug: 'acme', host: 'acme.example.com' }));
    expect(provision).toHaveBeenCalledTimes(1);
    expect(results.filter(Boolean)).toEqual([{ slug: 'acme', host: 'acme.example.com', url: 'https://acme.example.com/', siteUrl: '', readyDay: '' }]);
    expect(manager.hooks.emit).toHaveBeenCalledTimes(1);
    expect(meta.size).toBe(0);
  });

  it('returns the sold website\'s own address beside the console it opens in', async () => {
    const { results } = await race(1, async () => ({ slug: 'acme', host: 'app.example.com', siteHost: 'acme.example.com', siteHeld: true, readyAt: '' }));
    expect(results).toEqual([{ slug: 'acme', host: 'app.example.com', url: 'https://app.example.com/', siteUrl: 'https://acme.example.com/', siteHeld: true, readyAt: '', readyDay: '' }]);
  });

  it('a failed creation is logged and released for the next sign-in', async () => {
    const { results, meta, manager } = await race(1, async () => { throw new Error('boom'); });
    expect(results).toEqual([null]);
    expect(manager.writeLog).toHaveBeenCalledWith('ERROR', expect.stringContaining('boom'), 'system', expect.anything());
    expect(JSON.parse(meta.get(PendingSignupWorkspace.key(7))!)).toEqual({ siteId: 's1', name: 'Acme' });
  });
});

describe('the address a new workspace is opened at', () => {
  it('follows the scheme of the request behind TLS, with no port', () => {
    expect(SelfServeWorkspaceService.address('acme.example.com', { host: 'shop.example.com', proto: 'https' })).toBe('https://acme.example.com/');
  });

  it('keeps a non-standard port the platform is reached on', () => {
    expect(SelfServeWorkspaceService.address('acme.example.com', { host: 'shop.example.com:8200', proto: 'http' })).toBe('http://acme.example.com:8200/');
  });

  it('drops the default port of the scheme', () => {
    expect(SelfServeWorkspaceService.address('acme.example.com', { host: 'shop.example.com:443', proto: 'https' })).toBe('https://acme.example.com/');
  });
});
