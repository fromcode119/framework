import { afterEach, describe, expect, it, vi } from 'vitest';
import { PagePrefetch } from '@fromcode119/core/client';
import { AccountPageRecords } from '@react/account/account-page-records';
import { AccountSummaryStore } from '@react/account/account-summary-store';

/** The records inside an account page are for its first draw, and one person's never reach another's page. */
describe('AccountPageRecords', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps the counts of two drawn pages apart', () => {
    const pages = [Object.freeze({ a: 1 }), Object.freeze({ b: 1 })];
    const all = vi.spyOn(PagePrefetch, 'all');
    all.mockReturnValue(pages[0]!);
    AccountSummaryStore.open([{ sections: { orders: { count: 3 } } }]);
    expect(AccountSummaryStore.section('orders')?.count).toBe(3);
    all.mockReturnValue(pages[1]!);
    expect(AccountSummaryStore.section('orders')).toBeUndefined();
  });

  it('shows no record again once the person has moved on or changed something', () => {
    vi.spyOn(PagePrefetch, 'get').mockReturnValue({ data: { orders: [] }, person: { id: 1 } });
    expect(AccountPageRecords.read('x:y')).toEqual({ orders: [] });
    AccountSummaryStore.reload();
    expect(AccountPageRecords.read('x:y')).toBeNull();
    expect(AccountPageRecords.session()).toBeNull();
  });
});
