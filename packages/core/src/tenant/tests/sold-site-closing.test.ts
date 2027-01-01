import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { SoldSiteClosing } from '@core/tenant/sold-site-closing';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

const KEYS = SystemConstants.META_KEY;

/** One site sold by `shop`, and the day it is. */
class World {
  readonly site: Record<string, unknown> = { id: 'sold', slug: 'sold', state: 'active', visibility: 'public' };
  readonly meta = new Map<string, string>([[`shop/${KEYS.SIGNUP_WORKSPACE_CLOSES}`, 'true'], [`shop/${KEYS.SIGNUP_WORKSPACE_ARCHIVE_DAYS}`, '30']]);
  readonly deleted = vi.fn();
  private scope = '';
  readonly db = {
    withPlatformAdmin: (work: () => unknown) => work(),
    withTenant: async (id: string, work: () => Promise<unknown>) => { const before = this.scope; this.scope = id; try { return await work(); } finally { this.scope = before; } },
    findOne: async (_table: string, where: { key: string }) => { const value = this.meta.get(`${this.scope}/${where.key}`); return value === undefined ? null : { value }; },
    insert: async (_table: string, row: { key: string; value: string }) => { this.meta.set(`${this.scope}/${row.key}`, row.value); },
    update: async (table: string, where: { key: string }, patch: Record<string, string>) => { if (table === SystemConstants.TABLE.TENANTS) Object.assign(this.site, patch); else this.meta.set(`${this.scope}/${where.key}`, patch.value); },
    delete: this.deleted,
  };

  async sweep(day: number, paid = false): Promise<string> {
    vi.setSystemTime(Date.UTC(2027, 0, 1) + day * 86_400_000);
    await new SoldSiteClosing(this.db).follow('shop', ['sold'], paid);
    return `${this.site.state} ${this.site.visibility}`;
  }

  sale(): Promise<WorkspaceSale | null> {
    return WorkspaceSale.read(this.db, 'sold');
  }
}

describe('SoldSiteClosing', () => {
  let world: World;
  beforeEach(async () => {
    vi.useFakeTimers();
    world = new World();
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveById: async () => TenantRecord.from(world.site), invalidate: () => undefined } as never);
    await new WorkspaceSale('shop', '7').write(world.db, 'sold');
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('closes at once, writes the day down, archives after the days and deletes nothing', async () => {
    expect(await world.sweep(0)).toBe('active private');
    expect((await world.sale())?.closedAt).toBe('2027-01-01T00:00:00.000Z');
    expect(await world.sweep(29.9)).toBe('active private');
    expect(await world.sweep(30)).toBe('archived private');
    expect((await world.sale())?.archivedAt).toBe('2027-01-31T00:00:00.000Z');
    expect(await world.sweep(400)).toBe('archived private');
    expect(world.deleted).not.toHaveBeenCalled();
  });

  it('is put back as it was by a plan, before and after the archiving, and counts anew the next time', async () => {
    await world.sweep(0);
    expect(await world.sweep(10, true)).toBe('active public');
    await world.sweep(20);
    expect(await world.sweep(40)).toBe('active private');
    expect(await world.sweep(50)).toBe('archived private');
    expect(await world.sweep(60, true)).toBe('active public');
    expect(await world.sale()).toMatchObject({ closedFrom: '', closedAt: '', archivedAt: '' });
  });

  it('counts a site closed before the day was written down from the day it is first seen', async () => {
    await new WorkspaceSale('shop', '7', '7', false, 'public').write(world.db, 'sold');
    world.site.visibility = 'private';
    expect(await world.sweep(100)).toBe('active private');
    expect(await world.sweep(129)).toBe('active private');
    expect(await world.sweep(130)).toBe('archived private');
  });

  it('leaves alone what an operator decided: suspended stays so, and made active again is not archived twice', async () => {
    await world.sweep(0);
    world.site.state = 'suspended';
    expect(await world.sweep(31)).toBe('suspended private');
    expect(await world.sweep(32, true)).toBe('suspended public');
    world.site.state = 'active';
    await world.sweep(40);
    expect(await world.sweep(70)).toBe('archived private');
    world.site.state = 'active';
    expect(await world.sweep(90)).toBe('active private');
  });

  it('never archives where no days are stated, and does nothing for a seller that does not close', async () => {
    world.meta.set(`shop/${KEYS.SIGNUP_WORKSPACE_ARCHIVE_DAYS}`, '');
    await world.sweep(0);
    expect(await world.sweep(900)).toBe('active private');
    world.meta.set(`shop/${KEYS.SIGNUP_WORKSPACE_CLOSES}`, 'false');
    expect(await world.sweep(901, true)).toBe('active private');
  });
});
