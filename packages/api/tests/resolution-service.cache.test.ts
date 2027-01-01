const siteContext = vi.hoisted(() => ({ tenantId: undefined as string | undefined, revision: 0 }));
/** Signal handlers the service registered, by signal value: the settings save now arrives as a ProcessSignal. */
const signalHandlers = vi.hoisted(() => ({} as Record<string, (payload: any, local: boolean) => void>));

vi.mock('@fromcode119/core', () => ({
  FeatureAccess: class { readonly catalog = { list: () => [] }; },
  RequestServerTiming: { step: (_name: string, work: () => unknown) => work(), record: () => undefined, handlerReached: () => undefined },
  ProcessSignal: {
    SETTINGS_WRITTEN: { value: 'settings-written' },
    CACHE_PURGED: { value: 'cache-purged' },
    CONTENT_CHANGED: { value: 'content-changed' },
  },
  ProcessSignals: {
    on: (signal: { value: string }, handler: (payload: any, local: boolean) => void) => { signalHandlers[signal.value] = handler; return () => undefined; },
  },
  RequestContextUtils: {
    getTenantId: vi.fn(() => siteContext.tenantId),
  },
  SiteContentRevision: {
    current: vi.fn((tenantId: string | null) => `e.${siteContext.revision}.${tenantId ?? ''}`),
  },
  PluginTenantAccess: {
    warm: vi.fn(async () => undefined),
    isEnabledForCurrentTenant: vi.fn(() => true),
  },
  CoreServices: {
    getInstance: vi.fn(),
    reset: vi.fn(),
  },
  CoercionUtils: {
    toBoolean: vi.fn((value: unknown, fallback = false) => {
      if (typeof value === 'boolean') return value;
      const normalized = String(value ?? '').trim().toLowerCase();
      if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
      if (['false', '0', 'no', 'off'].includes(normalized)) return false;
      return fallback;
    }),
  },
  PluginState: {
    ACTIVE: 'active',
  },
  CollectionPermissionAction: {
    READ: { value: 'read' },
  },
  HookEventUtils: {
    HOOK_EVENTS: { SYSTEM_CACHE_PURGE: 'system:cache:purge' },
  },
  EnvUtils: {
    number: vi.fn((name: string, fallback: number) => {
      const raw = process.env[name];
      if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
      const parsed = Number(String(raw).trim());
      return Number.isFinite(parsed) ? parsed : fallback;
    }),
  },
  SystemConstants: {
    TABLE: {
      META: 'meta',
    },
  },
}));

import { CoreServices } from '@fromcode119/core';
import { ResolutionService } from '@api/services/resolution-service';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Harness {
  service: ResolutionService;
  find: vi.Mock;
  metaFind: vi.Mock;
  gatesApply: vi.Mock;
  hookHandlers: Record<string, (payload: any) => void>;
}

function buildHarness(overrides: {
  findImpl?: (collection: any, options: any) => Promise<any>;
  withHooks?: boolean;
  fields?: any[];
} = {}): Harness {
  const find = vi.fn().mockImplementation(
    overrides.findImpl ?? (() => Promise.resolve({ docs: [] })),
  );
  const metaFind = vi.fn().mockResolvedValue([]);
  const hookHandlers: Record<string, (payload: any) => void> = {};

  const manager: any = {
    db: { find: metaFind, findOne: vi.fn().mockResolvedValue(null) },
    getPlugins: vi.fn().mockReturnValue([{ state: 'active', manifest: { slug: 'alpha' } }]),
    registeredCollections: new Map([
      [
        'pages',
        {
          pluginSlug: 'system',
          collection: {
            slug: 'pages',
            shortSlug: 'pages',
            fields: overrides.fields ?? [{ name: 'slug' }, { name: 'customPermalink' }],
          },
        },
      ],
    ]),
  };
  if (overrides.withHooks !== false) {
    manager.hooks = {
      on: vi.fn((event: string, handler: (payload: any) => void) => {
        hookHandlers[event] = handler;
      }),
    };
  }
  const themeManager: any = {
    getActiveThemeDefaultPageContractOverrides: vi.fn().mockResolvedValue([]),
  };
  const gatesApply = vi.fn(async (resolved: any) => resolved);
  vi.spyOn(CoreServices, 'getInstance').mockReturnValue({
    contentResolutionGates: { apply: gatesApply },
    redirectResolvers: { resolve: vi.fn(async () => null) },
    canonicalPathResolvers: { resolve: vi.fn(async () => null) },
    defaultPageContractResolution: { resolveAll: vi.fn().mockReturnValue([]) },
  } as any);

  const service = new ResolutionService(manager, themeManager, { find } as any);
  return { service, find, metaFind, gatesApply, hookHandlers };
}

const matchContact = (_collection: any, options: any) => {
  if (options?.query?.slug === 'contact') {
    return Promise.resolve({ docs: [{ id: 7, slug: 'contact', title: 'Contact' }] });
  }
  return Promise.resolve({ docs: [] });
};

describe('ResolutionService anonymous result cache', () => {
  const ORIGINAL_TTL = process.env.RESOLVE_CACHE_TTL_MS;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    siteContext.tenantId = undefined;
    if (ORIGINAL_TTL === undefined) delete process.env.RESOLVE_CACHE_TTL_MS;
    else process.env.RESOLVE_CACHE_TTL_MS = ORIGINAL_TTL;
  });

  it('serves repeat anonymous resolutions from cache (no second DB scan)', async () => {
    const { service, find } = buildHarness({ findImpl: matchContact });

    const first = await service.resolveSlug('/contact', {});
    const callsAfterFirst = find.mock.calls.length;
    const second = await service.resolveSlug('/contact', {});

    expect(first?.doc?.id).toBe(7);
    expect(second).toEqual(first);
    expect(find.mock.calls.length).toBe(callsAfterFirst); // no additional queries
  });

  it('runs content-resolution gates per request even on cache hits, with the visitor identity', async () => {
    const { service, gatesApply } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', {});
    // Second request: cached raw resolution, but the gate DENIES this visitor.
    gatesApply.mockResolvedValueOnce(null);
    const denied = await service.resolveSlug('/contact', { user: undefined });

    expect(gatesApply).toHaveBeenCalledTimes(2);
    expect(gatesApply.mock.calls[1][1]).toEqual({ user: undefined, preview: undefined });
    expect(denied).toBeNull();
  });

  it('bypasses the cache entirely for authenticated requests (no read, no write)', async () => {
    const { service, find } = buildHarness({ findImpl: matchContact });
    const user = { id: 1, roles: ['member'] };

    await service.resolveSlug('/contact', { user });
    const afterFirst = find.mock.calls.length;
    await service.resolveSlug('/contact', { user });
    const afterSecond = find.mock.calls.length;
    expect(afterSecond).toBeGreaterThan(afterFirst); // authenticated never reads a cached result

    // The authenticated resolution must not have been written either: a following
    // anonymous request performs its own scan.
    await service.resolveSlug('/contact', {});
    expect(find.mock.calls.length).toBeGreaterThan(afterSecond);
  });

  it('bypasses the cache entirely for preview requests', async () => {
    const { service, find } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', { preview: true });
    const afterFirst = find.mock.calls.length;
    await service.resolveSlug('/contact', { preview: true });
    expect(find.mock.calls.length).toBeGreaterThan(afterFirst);
  });

  it('keys the cache on locale so locales never cross-contaminate', async () => {
    const { service, find } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', { locale: 'bg' });
    const afterFirst = find.mock.calls.length;
    await service.resolveSlug('/contact', { locale: 'en' });
    expect(find.mock.calls.length).toBeGreaterThan(afterFirst); // different key → fresh scan
  });

  it('keys the cache on the site, so one site never serves another site\'s page', async () => {
    // One api process serves every site. Keyed on path+locale alone, the first site to resolve a path
    // answered it for every other site for the whole TTL.
    const { service, find } = buildHarness({
      findImpl: (_collection: any, options: any) => options?.query?.slug === 'contact'
        ? Promise.resolve({ docs: [{ id: siteContext.tenantId === 'site-a' ? 1 : 2, slug: 'contact' }] })
        : Promise.resolve({ docs: [] }),
    });

    siteContext.tenantId = 'site-a';
    const a = await service.resolveSlug('/contact', {});
    siteContext.tenantId = 'site-b';
    const b = await service.resolveSlug('/contact', {});
    const afterB = find.mock.calls.length;
    siteContext.tenantId = 'site-a';
    const aAgain = await service.resolveSlug('/contact', {});

    expect(a?.doc?.id).toBe(1);
    expect(b?.doc?.id).toBe(2);
    expect(aAgain?.doc?.id).toBe(1);
    expect(find.mock.calls.length).toBe(afterB); // site-a's own entry is still a cache hit
  });

  it('keys the permalink-structure cache on the site', async () => {
    const { service, metaFind } = buildHarness({ findImpl: matchContact });

    siteContext.tenantId = 'site-a';
    await service.resolveSlug('/contact', {});
    const afterA = metaFind.mock.calls.length;
    siteContext.tenantId = 'site-b';
    await service.resolveSlug('/contact', {});
    expect(metaFind.mock.calls.length).toBeGreaterThan(afterA); // site-b reads its own structure
  });

  it('expires cached results after RESOLVE_CACHE_TTL_MS', async () => {
    process.env.RESOLVE_CACHE_TTL_MS = '40';
    const { service, find } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', {});
    const afterFirst = find.mock.calls.length;
    await sleep(70);
    await service.resolveSlug('/contact', {});
    expect(find.mock.calls.length).toBeGreaterThan(afterFirst);
  });

  it('drops a cached result once the site content revision moves, however young it is', async () => {
    const { service, find } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', {});
    const afterFirst = find.mock.calls.length;
    await service.resolveSlug('/contact', {});
    expect(find.mock.calls.length).toBe(afterFirst);
    siteContext.revision += 1;
    await service.resolveSlug('/contact', {});
    expect(find.mock.calls.length).toBeGreaterThan(afterFirst);
  });

  it('RESOLVE_CACHE_TTL_MS=0 disables result caching', async () => {
    process.env.RESOLVE_CACHE_TTL_MS = '0';
    const { service, find } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', {});
    const afterFirst = find.mock.calls.length;
    await service.resolveSlug('/contact', {});
    expect(find.mock.calls.length).toBeGreaterThan(afterFirst);
  });

  it('caches anonymous misses (negative cache) to absorb 404 storms', async () => {
    const { service, find } = buildHarness();

    const first = await service.resolveSlug('/nope', {});
    const afterFirst = find.mock.calls.length;
    const second = await service.resolveSlug('/nope', {});

    expect(first).toBeNull();
    expect(second).toBeNull();
    expect(find.mock.calls.length).toBe(afterFirst);
  });

  it('invalidates cached results on any collection write hook', async () => {
    const { service, find, hookHandlers } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', {});
    const afterFirst = find.mock.calls.length;
    expect(typeof hookHandlers['collection:*:saved']).toBe('function');
    hookHandlers['collection:*:saved']({ id: 7 });
    await service.resolveSlug('/contact', {});
    expect(find.mock.calls.length).toBeGreaterThan(afterFirst); // cache cleared → fresh scan
  });

  it('invalidates the permalink-structure cache on a settings save', async () => {
    const { service, metaFind, hookHandlers } = buildHarness({ findImpl: matchContact });

    await service.resolveSlug('/contact', {});
    expect(metaFind).toHaveBeenCalledTimes(1);
    // A different (uncached) slug reuses the cached permalink structure — no new meta scan.
    await service.resolveSlug('/other', {});
    expect(metaFind).toHaveBeenCalledTimes(1);

    signalHandlers['settings-written']({ keys: ['permalink_structure'] }, true);
    await service.resolveSlug('/third', {});
    expect(metaFind).toHaveBeenCalledTimes(2);
  });

  it('returns an isolated copy on cache hits — consumers cannot mutate the cached doc', async () => {
    const { service } = buildHarness({ findImpl: matchContact });

    const first: any = await service.resolveSlug('/contact', {});
    first.doc.title = 'MUTATED';
    const second: any = await service.resolveSlug('/contact', {});

    expect(second.doc.title).toBe('Contact');
  });

  it('preserves candidate priority order even though per-collection finds run in parallel', async () => {
    // '/contact' produces custom-permalink candidates ['/contact', 'contact'] then slug 'contact'.
    // ALL of them match different docs; the FIRST candidate must still win deterministically.
    const { service } = buildHarness({
      findImpl: (_collection: any, options: any) => {
        if (options?.query?.customPermalink === '/contact') return Promise.resolve({ docs: [{ id: 1 }] });
        if (options?.query?.customPermalink === 'contact') return Promise.resolve({ docs: [{ id: 2 }] });
        if (options?.query?.slug === 'contact') return Promise.resolve({ docs: [{ id: 3 }] });
        return Promise.resolve({ docs: [] });
      },
    });

    const result = await service.resolveSlug('/contact', { user: { id: 9 } }); // bypass cache — pure ordering test
    expect(result?.doc?.id).toBe(1);
  });

  it('falls through to later candidates when the first parallel find rejects', async () => {
    const { service } = buildHarness({
      findImpl: (_collection: any, options: any) => {
        if (options?.query?.customPermalink === '/contact') return Promise.reject(new Error('schema mismatch'));
        if (options?.query?.slug === 'contact') return Promise.resolve({ docs: [{ id: 3 }] });
        return Promise.resolve({ docs: [] });
      },
    });

    const result = await service.resolveSlug('/contact', { user: { id: 9 } });
    expect(result?.doc?.id).toBe(3);
  });
});

describe('ResolutionService staff-only fields', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  const fields = [
    { name: 'slug' },
    { name: 'customPermalink' },
    { name: 'content', withheldWhen: ['accessPassword'] },
    { name: 'accessPassword', staffOnly: true },
  ];
  const lockedPage = (_collection: any, options: any) => Promise.resolve(options?.query?.slug === 'locked'
    ? { docs: [{ id: 9, slug: 'locked', content: 'secret body', accessPassword: 'pw' }] }
    : { docs: [] });

  it('a gate sees the staff-only field it decides by; the visitor never does', async () => {
    const { service, find, gatesApply } = buildHarness({ findImpl: lockedPage, fields });

    const resolved: any = await service.resolveSlug('/locked', {});

    // The reads were made for resolution, so the conditional field is the gates' call…
    expect(find.mock.calls.some(([, req]) => Object.getOwnPropertySymbols(req).length > 0)).toBe(true);
    expect(gatesApply.mock.calls[0][0].doc.accessPassword).toBe('pw');
    // …and what reaches the visitor carries no staff-only value.
    expect(resolved.doc).not.toHaveProperty('accessPassword');
    expect(resolved.doc.content).toBe('secret body');
  });

  it('an administrator gets the whole document', async () => {
    const { service } = buildHarness({ findImpl: lockedPage, fields });

    const resolved: any = await service.resolveSlug('/locked', { user: { id: 1, roles: ['admin'] } });

    expect(resolved.doc.accessPassword).toBe('pw');
  });
});
