import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestContextUtils } from '@core/context/request-context';
import { ShownSiteRequest } from '@core/tenant/shown-site/shown-site-request';
import { ShownSites } from '@core/tenant/shown-site/shown-sites';
import { TenantMode } from '@core/tenant/tenant-mode';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';

/** Sites sharing one address: only the owner of it reaches one of them, and only inside their circle. */
class ShownFixture {
  static readonly calls: Array<{ site: unknown; event: string; payload: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any

  static install(): void {
    const row = (id: string, host: string, circle: string, address = '') => TenantRecord.from({ id, slug: id, primary_host: host, state: 'active', kind: 'site', circle_id: circle, public_address: address });
    const sites = [
      row('main', 'example.com', 'c1'), row('de', 'de.example.com', 'c1', 'example.com/de'),
      row('fr', 'fr.example.com', 'c2', 'example.com/fr'), row('other', 'other.com', 'c1'),
    ];
    vi.spyOn(TenantMode, 'isEnabled').mockReturnValue(true);
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ listActive: async () => sites } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
  }

  static ask(from: string, path: string): Promise<unknown> {
    const db = { withTenant: (_id: string, work: () => unknown) => work() };
    const hooks = { call: async (event: string, request: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      ShownFixture.calls.push({ site: RequestContextUtils.getTenantId(), event, payload: request.payload });
      return { ...request, answer: 'heard' };
    } };
    return RequestContextUtils.storage.run({ tenantId: from }, () => new ShownSiteRequest(db, hooks as any).ask(path, 'notice', { a: 1 })); // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}

afterEach(() => { vi.restoreAllMocks(); ShownFixture.calls.length = 0; });

describe('sites under one address', () => {
  it('tells a site its path and the owner whose address it shows', async () => {
    ShownFixture.install();
    const sites = new ShownSites({});
    expect(await sites.addressOf('main')).toEqual({ path: '', shows: ['/de'] });
    expect(await sites.addressOf('de')).toEqual({ path: '/de', shows: [] });
    expect(await sites.addressOf('fr')).toEqual({ path: '', shows: [] });
    expect((await sites.ownerOf('de'))?.id).toBe('main');
    expect(await sites.ownerOf('main')).toBeNull();
  });

  it('hands a request to the site at that path, in its own scope', async () => {
    ShownFixture.install();
    expect(await ShownFixture.ask('main', '/de')).toBe('heard');
    expect(ShownFixture.calls).toEqual([{ site: 'de', event: 'tenants:shown-site:notice', payload: { a: 1 } }]);
  });

  it('reaches no site outside the circle, and nothing from a site that owns no such address', async () => {
    ShownFixture.install();
    expect(await ShownFixture.ask('main', '/fr')).toBeNull();
    expect(await ShownFixture.ask('other', '/de')).toBeNull();
    expect(await ShownFixture.ask('de', '/de')).toBeNull();
    expect(ShownFixture.calls).toEqual([]);
  });
});
