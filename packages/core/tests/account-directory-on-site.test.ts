import { describe, expect, it } from 'vitest';
import { AccountDirectory } from '@core/tenant/accounts/account-directory';

/** A customers' console signs in the site's own customers: their accounts belong to the site. */
describe('AccountDirectory.findOnSite', () => {
  const db = (rows: Array<{ email: string; account_scope: string }>) => ({
    findOne: async (_table: string, where: { email: string; account_scope: string }) =>
      rows.find((row) => row.email === where.email && row.account_scope === where.account_scope) ?? null,
  });

  it("finds the account a site keeps, in the site's own scope", async () => {
    const found = await AccountDirectory.findOnSite(db([{ email: 'a@x.test', account_scope: 'site:shop' }]), 'a@x.test', { id: 'shop', circleId: '' });
    expect(found?.account_scope).toBe('site:shop');
  });

  it("uses the circle's scope for a site in a circle", async () => {
    const rows = [{ email: 'a@x.test', account_scope: 'circle:c1' }];
    expect(await AccountDirectory.findOnSite(db(rows), 'a@x.test', { id: 'shop', circleId: 'c1' })).toBeTruthy();
  });

  it("never finds another site's account, and nothing without a site", async () => {
    const rows = [{ email: 'a@x.test', account_scope: 'site:other' }];
    expect(await AccountDirectory.findOnSite(db(rows), 'a@x.test', { id: 'shop', circleId: '' })).toBeNull();
    expect(await AccountDirectory.findOnSite(db(rows), 'a@x.test', null)).toBeNull();
  });
});
