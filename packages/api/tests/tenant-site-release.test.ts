import { describe, expect, it, vi } from 'vitest';
import { SiteBaseUrl, SystemConstants, TenantRecord, WorkspaceSale } from '@fromcode119/core';
import { TenantSiteRelease } from '@api/services/tenants/tenant-site-release';

/** A site built for its buyer: opening it tells the buyer once, and nothing else does. */
const site = (visibility: string) => TenantRecord.from({ id: 'acme', slug: 'acme', primary_host: 'acme.example.com', host_aliases: '[]', state: 'active', visibility });

function platform(held: boolean) {
  const meta = new Map<string, string>([[WorkspaceSale.SALE_KEY, JSON.stringify({ sellerSiteId: 'shop', ownerUserId: '7', buyerUserId: '7', held })]]);
  const db: any = {
    withTenant: async (_id: string, fn: () => Promise<unknown>) => fn(),
    withPlatformAdmin: async (fn: () => Promise<unknown>) => fn(),
    findOne: async (table: string, where: any) => (table === SystemConstants.TABLE.USERS
      ? { email: 'buyer@example.com', first_name: 'Sam' }
      : meta.has(where.key) ? { key: where.key, value: meta.get(where.key) } : null),
    update: async (_t: string, where: any, patch: any) => { meta.set(where.key, patch.value); },
    insert: async (_t: string, row: any) => { meta.set(row.key, row.value); },
  };
  const send = vi.fn(async () => {});
  const call = vi.fn(async (_event: string, sold: any) => ({ ...sold, freeUntil: '2027-01-02T12:00:00.000Z' }));
  const manager: any = { hooks: { call }, email: { send }, integrations: { getConfig: async () => ({ config: { fromAddress: 'hello@shop.example.com' } }) } };
  return { meta, send, call, release: new TenantSiteRelease(db, manager) };
}

describe('TenantSiteRelease', () => {
  it('tells the buyer when the site built for them is opened, and only the first time', async () => {
    vi.spyOn(SiteBaseUrl, 'forSite').mockResolvedValue('https://acme.example.com');
    process.env.EMAIL_FROM = 'hello@shop.example.com';
    const { send, call, release } = platform(true);
    await release.apply(site('private'), site('public'), {});
    await release.apply(site('private'), site('public'), {});
    expect(send).toHaveBeenCalledTimes(1);
    expect(call.mock.calls).toEqual([[TenantSiteRelease.OPENED, { workspaceId: 'acme', buyerUserId: '7', freeUntil: '' }]]);
    expect((send.mock.calls[0] as any)[0]).toMatchObject({ to: 'buyer@example.com', template: 'site-ready' });
    expect((send.mock.calls[0] as any)[0].text).toContain('https://acme.example.com');
    expect((send.mock.calls[0] as any)[0].text).toContain('Hi Sam,');
    expect((send.mock.calls[0] as any)[0].text).toMatch(/free to try until .*2/);
    delete process.env.EMAIL_FROM;
    vi.restoreAllMocks();
  });

  it('sends nothing while the site stays closed, or for one nobody held back', async () => {
    const held = platform(true);
    await held.release.apply(site('private'), site('private'), { message: 'Working on the navigation', stage: 'stepTwo' });
    expect(held.send).not.toHaveBeenCalled();
    expect(held.meta.get(SystemConstants.META_KEY.HOLDING_MESSAGE)).toBe('Working on the navigation');
    expect(held.meta.get(SystemConstants.META_KEY.HOLDING_STAGE)).toBe('stepTwo');
    const open = platform(false);
    await open.release.apply(site('private'), site('public'), {});
    expect(open.send).not.toHaveBeenCalled();
  });
});
