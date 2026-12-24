import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspacePlanGrants } from '@core/tenant/workspace-plan-grants';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

const grants = (sales: Record<string, Partial<WorkspaceSale>>) => {
  vi.spyOn(WorkspaceSale, 'read').mockImplementation(async (_db, id) => (sales[id] as WorkspaceSale) ?? null);
  const rows = Object.keys(sales).map((id) => ({ id }));
  return new WorkspacePlanGrants({ withPlatformAdmin: (work: () => unknown) => work(), find: async () => rows });
};

describe('WorkspacePlanGrants.building', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is true while nothing the account bought is handed over', async () => {
    expect(await grants({ a: { sellerSiteId: 'shop', buyerUserId: '7', held: true } }).building('shop', '7')).toBe(true);
  });

  it('is false once one of them is', async () => {
    const mixed = grants({ a: { sellerSiteId: 'shop', buyerUserId: '7', held: true }, b: { sellerSiteId: 'shop', buyerUserId: '7', held: false } });
    expect(await mixed.building('shop', '7')).toBe(false);
  });

  it('speaks only of what this site sold this account', async () => {
    const others = grants({ a: { sellerSiteId: 'other', buyerUserId: '7', held: true }, b: { sellerSiteId: 'shop', buyerUserId: '8', held: true } });
    expect(await others.building('shop', '7')).toBe(false);
  });
});
