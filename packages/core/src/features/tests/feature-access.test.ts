import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FeatureAccess } from '@core/features/feature-access';
import { FeatureAudience } from '@core/features/feature-audience';
import { AccessLevel } from '@core/plugin/context/enums/access-level.enum';
import { BaseRouter } from '@core/base/base-router';
import { FeatureRouteGate } from '@core/features/feature-route-gate';
import { FeatureTestSite } from '@core/features/tests/feature-test-site';
import { RequestContextUtils } from '@core/context/request-context';
import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';
import { FeaturesContextProxy } from '@core/plugin/context/features';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { SiteContentRevision } from '@core/tenant/site-content-revision';
import { TenantMode } from '@core/tenant/tenant-mode';

const ID = 'plugin:garden:star-map';
const RULES = '_system_feature_rules';

describe('who sees a feature', () => {
  let site: FeatureTestSite;
  let access: FeatureAccess;
  const choose = async (kind: string, members: string[] = []) => access.rules.save(access.catalog.find(ID)!, FeatureAudience.from({ kind, members }));

  beforeEach(() => {
    SiteContentRevision.bump(null);
    site = new FeatureTestSite();
    site.install('garden', [{ key: 'star-map', name: { en: 'Star map' }, starts: 'nobody', blocks: ['garden.stars'] }, { key: 'paths', name: 'Paths' }]);
    access = new FeatureAccess(site as never);
  });
  afterEach(() => { TenantMode.reset(); CapabilityProviderRegistry.reset(); });

  it('lists what an extension declares as soon as it runs, and nothing once it is gone', async () => {
    expect(access.catalog.list().map((feature) => feature.id)).toEqual([ID, 'plugin:garden:paths']);
    await choose('everyone');
    site.plugins.delete('garden');
    expect(access.catalog.list()).toEqual([]);
    expect(await access.isOpen(ID, 7)).toBe(false);
    expect(site.rows(RULES)).toHaveLength(1);
  });

  it('reads a theme\'s features the same way', () => {
    site.theme = { slug: 'meadow', name: 'Meadow', features: [{ key: 'night', name: 'Night look' }] };
    expect(access.catalog.list().map((feature) => feature.id)).toContain('theme:meadow:night');
  });

  it('starts as the extension declares: closed when it says nobody, open when it says nothing', async () => {
    expect(await access.isOpen(ID, 7)).toBe(false);
    expect(await access.isOpen('plugin:garden:paths', null)).toBe(true);
    expect(await access.openTo(null)).toEqual(['plugin:garden:paths']);
  });

  it('closes on a starting word it does not know', async () => {
    site.install('garden', [{ key: 'star-map', name: 'Star map', starts: 'some' }]);
    expect(await access.isOpen(ID, 7)).toBe(false);
  });

  it('shows it to the chosen people only, never to a signed-out visitor', async () => {
    await choose('people', ['7', '8']);
    expect(await access.isOpen(ID, 7)).toBe(true);
    expect(await access.isOpen(ID, '8')).toBe(true);
    expect(await access.isOpen(ID, 9)).toBe(false);
    expect(await access.isOpen(ID, undefined)).toBe(false);
    expect([...await access.closedBlocks(9)]).toEqual(['garden.stars']);
    expect([...await access.closedBlocks(7)]).toEqual([]);
  });

  it('remembers the choice before the last one', async () => {
    await choose('people', ['7']);
    await choose('everyone');
    const rule = await access.rules.current(ID);
    expect(rule?.previous.toRecord()).toEqual({ kind: 'people', members: ['7'] });
    expect(site.rows(RULES)).toHaveLength(1);
  });

  it('reads a role from the account on a single-site install', async () => {
    site.rows('users').push({ id: 7, roles: ['team'] }, { id: 8, roles: [] });
    await choose('role', ['team']);
    expect(await access.isOpen(ID, 7)).toBe(true);
    expect(await access.isOpen(ID, 8)).toBe(false);
  });

  it('reads a role from the membership of the site being served, where there are several', async () => {
    TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });
    PluginTenantAccess.configure({ find: async () => [{ plugin_slug: 'garden', state: 'active' }] });
    site.rows('_system_tenant_memberships').push(
      { user_id: '7', tenant_id: 'a', roles: ['team'], state: 'active' },
      { user_id: '7', tenant_id: 'b', roles: [], state: 'active' },
    );
    const at = <T>(tenantId: string, work: () => Promise<T>) => RequestContextUtils.storage.run({ tenantId } as never, work);
    await PluginTenantAccess.warm('a');
    await PluginTenantAccess.warm('b');
    await at('a', () => choose('role', ['team']));
    expect(await at('a', () => access.isOpen(ID, 7))).toBe(true);
    SiteContentRevision.bump('b');
    expect(await at('b', () => access.isOpen(ID, 7))).toBe(false);
  });

  it('asks the extension that offers a group, and closes when it is gone or says anything but yes', async () => {
    let answer: unknown = true;
    site.install('club', [], { isInAudienceGroup: async ({ group, userId }: any) => (group === 'gold' && userId === '7' ? answer : false) });
    CapabilityProviderRegistry.provide({ capability: 'audience.group', slug: 'club', namespace: 'com.sample', id: 'gold', label: 'Gold members' });
    expect(access.groups.list()).toEqual([{ id: 'club:gold', label: 'Gold members', labels: {} }]);
    await choose('group', ['club:gold']);
    expect(await access.isOpen(ID, 7)).toBe(true);
    expect(await access.isOpen(ID, 8)).toBe(false);
    answer = 'yes';
    expect(await access.isOpen(ID, 7)).toBe(false);
    answer = true;
    site.plugins.delete('club');
    expect(await access.isOpen(ID, 7)).toBe(false);
  });

  it('closes when the rules cannot be read, and opens again once they can', async () => {
    await choose('everyone');
    site.broken = true;
    expect(await access.isOpen(ID, 7)).toBe(false);
    site.broken = false;
    expect(await access.isOpen(ID, 7)).toBe(true);
  });

  it('closes on a damaged row', async () => {
    site.rows(RULES).push({ feature_id: ID, audience: '{"kind":"every' });
    expect(await access.isOpen(ID, 7)).toBe(false);
  });

  it('takes a choice an extension kept itself once, and never over one made here', async () => {
    const features = FeaturesContextProxy.createFeaturesProxy(site.plugins.get('garden'), site as never);
    expect(await features.startWith('star-map', { kind: 'people', members: ['7'] })).toBe(true);
    expect(await features.isOpen('star-map', 7)).toBe(true);
    expect(await features.startWith('star-map', { kind: 'everyone', members: [] })).toBe(false);
    expect(await features.isOpen('star-map', 9)).toBe(false);
    await expect(features.isOpen('somebody-elses', 7)).rejects.toThrow('does not declare');
  });

  it('knows a feature that came with an update of the running plugin', async () => {
    const plugin = site.plugins.get('garden')!;
    const features = FeaturesContextProxy.createFeaturesProxy(plugin, site as never);
    await expect(features.isOpen('moon-map', 7)).rejects.toThrow('does not declare');
    plugin.manifest = { ...plugin.manifest, features: [{ key: 'moon-map', name: 'Moon map', starts: 'nobody' }] } as never;
    expect(await features.startWith('moon-map', { kind: 'people', members: ['7'] })).toBe(true);
    expect(await features.isOpen('moon-map', 7)).toBe(true);
  });

  it('remembers the chosen people while the feature is open to somebody else', async () => {
    await choose('people', ['7', '8']);
    await choose('everyone', []);
    await choose('nobody', []);
    expect((await access.rules.current(ID))?.people).toEqual(['7', '8']);
  });

  it('answers a closed route as not found, and a route may only name a declared feature', async () => {
    await choose('people', ['7']);
    const ask = async (id: number | undefined) => {
      const seen: any = { passed: false };
      const res: any = { status: (code: number) => { seen.status = code; return res; }, json: (body: any) => { seen.code = body.code; } };
      await FeatureRouteGate.middleware('garden', site as never, () => ({ access: 'self', feature: 'star-map' }) as never)({ user: id ? { id } : undefined }, res, () => { seen.passed = true; });
      return seen;
    };
    expect(await ask(7)).toEqual({ passed: true });
    expect(await ask(9)).toEqual({ passed: false, status: 404, code: 'FEATURE_NOT_OPEN' });
    expect(await ask(undefined)).toEqual({ passed: false, status: 404, code: 'FEATURE_NOT_OPEN' });
    expect(() => FeatureRouteGate.assertDeclared(site.plugins.get('garden'), { feature: 'star-mop' } as never, '/x')).toThrow('does not declare');
  });

  it('gates a route declared inside a router the plugin hands over whole', async () => {
    await choose('people', ['7']);
    class GardenRouter extends BaseRouter {
      protected registerRoutes(): void {
        this.get('/stars', { access: AccessLevel.SELF, feature: 'star-map' }, (_req, res) => { res.json({ stars: 3 }); });
        this.get('/open', { access: AccessLevel.SELF }, (_req, res) => { res.json({ open: true }); });
      }
    }
    const router = new GardenRouter().router;
    const ask = (id: number | undefined, url: string) => new Promise<any>((resolve, reject) => {
      const seen: any = {};
      const res: any = { status: (code: number) => { seen.status = code; return res; }, json: (body: any) => resolve({ ...seen, ...body }) };
      router({ method: 'GET', url, user: id ? { id, roles: ['customer'] } : undefined } as never, res, (error: unknown) => reject(error ?? new Error('no route')));
    });
    // Handed over nowhere yet: nobody is let by.
    expect(await ask(7, '/stars')).toMatchObject({ status: 404, code: 'FEATURE_NOT_OPEN' });
    FeatureRouteGate.bindRouters(site.plugins.get('garden'), site as never, [router], '/');
    expect(await ask(7, '/stars')).toEqual({ stars: 3 });
    expect(await ask(9, '/stars')).toMatchObject({ status: 404, code: 'FEATURE_NOT_OPEN' });
    expect(await ask(9, '/open')).toEqual({ open: true });
  });
});
