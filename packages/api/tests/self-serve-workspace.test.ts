import { SystemConstants, TenantKindPreset } from '@fromcode119/core';
import { SelfServeWorkspaceService } from '@api/services/tenants/self-serve-workspace-service';
import { TenantSignupWorkspace } from '@api/services/tenants/tenant-signup-workspace';

/**
 * Sign-up that also creates the person their own workspace.
 *
 * Pinned here: what address a workspace gets from the words a person typed, that it never takes an
 * address another tenant answers on, and that the operator's setting is either fully on or fully off —
 * a preset with no domain would switch on a sign-up that creates nothing.
 */

const PRESETS = [new TenantKindPreset('acme', 'Acme', '', ['acme-plugin'], 'acme')];

describe('TenantSignupWorkspace.parse', () => {
  it('is off when both are blank', () => {
    const value = TenantSignupWorkspace.parse({ preset: '', domain: '' }, PRESETS);
    expect(value.enabled).toBe(false);
  });

  it('keeps a known preset and a bare domain', () => {
    const value = TenantSignupWorkspace.parse({ preset: 'acme', domain: 'Example.com' }, PRESETS);
    expect(value.toJSON()).toEqual({ preset: 'acme', domain: 'example.com' });
    expect(value.enabled).toBe(true);
  });

  it('refuses half a setting', () => {
    expect(() => TenantSignupWorkspace.parse({ preset: 'acme', domain: '' }, PRESETS)).toThrow(/domain/);
    expect(() => TenantSignupWorkspace.parse({ preset: '', domain: 'example.com' }, PRESETS)).toThrow(/preset/);
  });

  it('refuses a preset nothing installed declares, and a domain with a scheme', () => {
    expect(() => TenantSignupWorkspace.parse({ preset: 'nope', domain: 'example.com' }, PRESETS)).toThrow(/Unknown workspace preset/);
    expect(() => TenantSignupWorkspace.parse({ preset: 'acme', domain: 'https://example.com' }, PRESETS)).toThrow(/bare hostname/);
  });

  it('reads and writes the two site settings on the site\'s own scope', async () => {
    const meta = new Map<string, string>();
    const scopes: string[] = [];
    const db: any = {
      withTenant: async (id: string, fn: () => Promise<unknown>) => { scopes.push(id); return fn(); },
      findOne: async (_t: string, where: any) => (meta.has(where.key) ? { key: where.key, value: meta.get(where.key) } : null),
      update: async (_t: string, where: any, patch: any) => { meta.set(where.key, patch.value); },
      insert: async (_t: string, row: any) => { meta.set(row.key, row.value); },
    };
    await TenantSignupWorkspace.parse({ preset: 'acme', domain: 'example.com' }, PRESETS).write(db, 'site-a');
    expect(meta.get(SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET)).toBe('acme');
    expect(meta.get(SystemConstants.META_KEY.SIGNUP_WORKSPACE_DOMAIN)).toBe('example.com');
    expect((await TenantSignupWorkspace.read(db, 'site-a')).toJSON()).toEqual({ preset: 'acme', domain: 'example.com' });
    expect(new Set(scopes)).toEqual(new Set(['site-a']));
  });
});

describe('SelfServeWorkspaceService labels', () => {
  const none = { slugs: new Set<string>(), hosts: new Set<string>() };

  it('takes the label from the name the person typed', () => {
    expect(SelfServeWorkspaceService.baseLabel('Acme Studio', 'owner@mail.test')).toBe('acme-studio');
  });

  it('falls back to the email when the name has no latin letters', () => {
    expect(SelfServeWorkspaceService.baseLabel('Вселенски портал', 'portal88@mail.test')).toBe('portal88');
  });

  it('never yields an empty label', () => {
    expect(SelfServeWorkspaceService.baseLabel('!!!', '@@@')).toBe('workspace');
  });

  it('skips a label another tenant uses as a slug or a host, and reserved names', () => {
    const taken = { slugs: new Set(['acme']), hosts: new Set(['acme-2.example.com']) };
    expect(SelfServeWorkspaceService.freeLabel('acme', 'example.com', taken)).toBe('acme-3');
    expect(SelfServeWorkspaceService.freeLabel('www', 'example.com', none)).toBe('www-2');
    expect(SelfServeWorkspaceService.freeLabel('fresh', 'example.com', none)).toBe('fresh');
  });
});

describe('the pending sign-up workspace is created once', () => {
  async function race(count: number, provision: () => Promise<any>) {
    const { AuthControllerRegistration } = await import('@api/controllers/auth/auth-controller-registration');
    const meta = new Map<string, string>([['signup_workspace_pending:7', JSON.stringify({ siteId: 's1', name: 'Acme' })]]);
    const controller: any = Object.create(AuthControllerRegistration.prototype);
    controller.selfServeWorkspaces = { provision: vi.fn(provision) };
    controller.manager = { hooks: { emit: vi.fn() }, writeLog: vi.fn(async () => undefined) };
    controller.getMetaValue = async (key: string) => meta.get(key) ?? null;
    controller.deleteMeta = async (key: string) => { meta.delete(key); };
    controller.db = {
      withPlatformAdmin: (fn: () => unknown) => fn(),
      // Conditional: changes the row only while it still holds the value the caller read.
      update: async (_t: string, where: any, values: any) => {
        await Promise.resolve();
        if (meta.get(where.key) !== where.value) return null;
        meta.set(where.key, values.value);
        return { key: where.key, value: values.value };
      },
    };
    const results = await Promise.all(Array.from({ length: count }, () => controller.provisionPendingWorkspace('7', 'a@b.test')));
    return { results, provision: controller.selfServeWorkspaces.provision, meta };
  }

  it('two requests at once create one workspace', async () => {
    const { results, provision, meta } = await race(2, async () => ({ slug: 'acme', host: 'acme.example.com' }));
    expect(provision).toHaveBeenCalledTimes(1);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(meta.size).toBe(0);
  });

  it('a failed creation is released for the next sign-in', async () => {
    const { results, meta } = await race(1, async () => { throw new Error('boom'); });
    expect(results).toEqual([null]);
    expect(JSON.parse(meta.get('signup_workspace_pending:7')!)).toEqual({ siteId: 's1', name: 'Acme' });
  });
});

describe('the address a new workspace is opened at', () => {
  async function urlFor(headers: Record<string, string>) {
    const { AuthControllerRegistration } = await import('@api/controllers/auth/auth-controller-registration');
    const req: any = { protocol: 'http', headers, get: (name: string) => headers[name.toLowerCase()] };
    return (AuthControllerRegistration as any).workspaceUrl(req, 'acme.example.com');
  }

  it('follows the scheme of the request behind TLS, with no port', async () => {
    expect(await urlFor({ host: 'shop.example.com', 'x-forwarded-proto': 'https' })).toBe('https://acme.example.com/');
  });

  it('keeps a non-standard port the platform is reached on', async () => {
    expect(await urlFor({ host: 'shop.example.com:8200' })).toBe('http://acme.example.com:8200/');
  });

  it('drops the default port of the scheme', async () => {
    expect(await urlFor({ 'x-forwarded-host': 'shop.example.com:443', host: 'api', 'x-forwarded-proto': 'https' })).toBe('https://acme.example.com/');
  });
});
