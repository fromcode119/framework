import { afterEach, describe, expect, it, vi } from 'vitest';
import { SiteFamilies } from '@core/tenant/site-family/site-families';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';

/** Sites as recorded, and the sales the workspaces carry. */
class FamilyFixture {
  static reads = 0;

  static async under(rows: Array<Record<string, unknown>>, sales: Record<string, string> = {}, listed = rows.map((row) => String(row.id))): Promise<Record<string, string>> {
    const sites = rows.map((row) => TenantRecord.from({ slug: row.id, state: 'active', kind: 'site', ...row }));
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ listActive: async () => sites } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    const families = new SiteFamilies(FamilyFixture.db(sales));
    await families.mark(listed.map((id) => ({ id })));
    return Object.fromEntries((await families.mark(listed.map((id) => ({ id })))).map((entry) => [entry.id, entry.under]));
  }

  private static db(sales: Record<string, string>): unknown {
    let bound = '';
    return {
      withTenant: async (id: string, work: () => unknown) => { bound = id; return work(); },
      findOne: async () => { FamilyFixture.reads += 1; return sales[bound] ? { value: JSON.stringify({ sellerSiteId: sales[bound], ownerUserId: '7' }) } : null; },
    };
  }
}

afterEach(() => { vi.restoreAllMocks(); FamilyFixture.reads = 0; });

describe('SiteFamilies', () => {
  it('puts a site shown at a path under the site that owns the address, in one circle only', async () => {
    expect(await FamilyFixture.under([
      { id: 'main', primary_host: 'example.com', circle_id: 'c1' },
      { id: 'de', primary_host: '', circle_id: 'c1', public_address: 'example.com/de' },
      { id: 'fr', primary_host: '', circle_id: 'c2', public_address: 'example.com/fr' },
    ])).toEqual({ main: '', de: 'main', fr: '' });
  });

  it('puts a subdomain under its domain, and never one name that merely ends like another', async () => {
    expect(await FamilyFixture.under([
      { id: 'main', primary_host: 'example.com' }, { id: 'test', primary_host: 'test.example.com' }, { id: 'other', primary_host: 'myexample.com' },
    ])).toEqual({ main: '', test: 'main', other: '' });
  });

  it('puts a sold workspace under its seller, and reads each sale once', async () => {
    expect(await FamilyFixture.under([
      { id: 'main', primary_host: 'example.com' }, { id: 'shop', primary_host: 'shop.test' },
      { id: 'sold', kind: 'workspace', primary_host: 'sold.example.com' }, { id: 'own', kind: 'workspace', primary_host: 'own.example.com' },
    ], { sold: 'shop' })).toEqual({ main: '', shop: '', sold: 'shop', own: 'main' });
    expect(FamilyFixture.reads).toBe(2);
  });

  it('lists everything in the topmost site', async () => {
    expect(await FamilyFixture.under([
      { id: 'main', primary_host: 'example.com' }, { id: 'market', primary_host: 'market.example.com' }, { id: 'sold', kind: 'workspace', primary_host: '' },
    ], { sold: 'market' })).toEqual({ main: '', market: 'main', sold: 'main' });
  });

  it('names no main site that is not in the list it was given', async () => {
    expect(await FamilyFixture.under([{ id: 'main', primary_host: 'example.com' }, { id: 'test', primary_host: 'test.example.com' }], {}, ['test'])).toEqual({ test: '' });
  });
});
