import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RequestContextUtils } from '@core/context/request-context';
import { TenantMode } from '@core/tenant/tenant-mode';
import { PlatformContextProxy } from '@core/plugin/context/platform';
import { PluginPlatformRoute } from '@core/plugin/context/plugin-platform-route';
import { PluginPlatformClaims } from '@core/plugin/platform/plugin-platform-claims';
import { HandoffsTable } from '@core/plugin/platform/tests/handoffs-table';

/** Claims and counters in memory, each with its real unique key. */
class Tables {
  private readonly byName = new Map<string, HandoffsTable>();
  private table = (name: string) => this.byName.get(name) ?? this.byName.set(name, new HandoffsTable()).get(name)!;
  private static unique = (name: string, a: any, b: any) => a.plugin_slug === b.plugin_slug && a.claim_key === b.claim_key && (!name.includes('counters') || a.name === b.name);
  findOne = (name: string, where: any) => this.table(name).findOne(name, where);
  find = (name: string, query: any) => this.table(name).find(name, query);
  insert = (name: string, row: any) => {
    if (this.table(name).rows.some((r) => Tables.unique(name, r, row))) throw new Error('unique violation');
    return this.table(name).insert(name, { nonce: `${name}:${this.table(name).rows.length}`, ...row });
  };
  update = (name: string, where: any, values: any) => this.table(name).update(name, where, values);
  delete = (name: string, where: any) => this.table(name).delete(name, where);
}

/** A count kept on a connected account follows the account, not the site that connected it. */
describe('context.platform key counters', () => {
  const as = <T>(tenantId: string, work: () => Promise<T>) => RequestContextUtils.storage.run({ tenantId } as any, work);
  let db: Tables;
  let ctx: ReturnType<typeof PlatformContextProxy.createPlatformProxy>;
  let claims: PluginPlatformClaims;

  beforeEach(() => {
    TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });
    db = new Tables();
    ctx = PlatformContextProxy.createPlatformProxy({ db } as any, { manifest: { slug: 'replies', platform: true } });
    claims = new PluginPlatformClaims(db as any);
  });
  afterEach(() => TenantMode.reset());

  it('counts on the key and carries the count to the next site that holds it', async () => {
    await claims.claim('replies', '1', ['page-a']);
    expect(await as('1', () => ctx.keyCounter('page-a', 'used:2026-12'))).toBe(0);
    expect(await as('1', () => ctx.advanceKeyCounter('page-a', 'used:2026-12'))).toBe(1);
    expect(await as('1', () => ctx.advanceKeyCounter('page-a', 'used:2026-12'))).toBe(2);
    expect(await as('1', () => ctx.keyCounter('page-a', 'other'))).toBe(0);

    await as('1', () => ctx.release(['page-a']));
    await claims.claim('replies', '2', ['page-a']);
    expect(await as('2', () => ctx.keyCounter('page-a', 'used:2026-12'))).toBe(2);
    expect(await as('2', () => ctx.advanceKeyCounter('page-a', 'used:2026-12'))).toBe(3);
  });

  it('refuses a key the site does not hold, and refuses outside a site', async () => {
    await claims.claim('replies', '1', ['page-a']);
    await expect(as('2', () => ctx.keyCounter('page-a', 'used'))).rejects.toThrow(PluginPlatformRoute.NOT_OWNER);
    await expect(as('2', () => ctx.advanceKeyCounter('page-a', 'used'))).rejects.toThrow(PluginPlatformRoute.NOT_OWNER);
    await expect(as('1', () => ctx.advanceKeyCounter('page-b', 'used'))).rejects.toThrow(PluginPlatformRoute.NOT_OWNER);
    await expect(RequestContextUtils.storage.run({} as any, () => ctx.keyCounter('page-a', 'used'))).rejects.toThrow(PluginPlatformRoute.NEEDS_TENANT);
  });

  it('gives each of two concurrent callers its own number', async () => {
    await claims.claim('replies', '1', ['page-a']);
    const values = await as('1', () => Promise.all([ctx.advanceKeyCounter('page-a', 'used'), ctx.advanceKeyCounter('page-a', 'used'), ctx.advanceKeyCounter('page-a', 'used')]));
    expect([...values].sort()).toEqual([1, 2, 3]);
  });
});
