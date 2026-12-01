import { describe, expect, it } from 'vitest';
import { AccountScopePlan } from '@core/tenant/accounts/account-scope-plan';
import { ScopedAccount } from '@core/tenant/accounts/scoped-account';

const account = (id: string, scope: string, siteIds: string[], options: { email?: string; staff?: boolean } = {}) =>
  new ScopedAccount(id, options.email ?? `${id}@example.com`, '', scope, options.staff ?? false, siteIds);

const scopes = (entries: Record<string, string>) => new Map(Object.entries(entries));
const moved = (plan: AccountScopePlan) => Object.fromEntries(plan.moves.map((move) => [move.userId, move.scope]));

describe('AccountScopePlan', () => {
  const alone = scopes({ a: 'site:a', b: 'site:b' });
  const joined = scopes({ a: 'circle:c', b: 'circle:c' });

  it('gives a one-site customer that site, and keeps staff with the console', () => {
    const plan = AccountScopePlan.for([
      account('1', 'console', ['a']),
      account('2', 'console', ['a'], { staff: true }),
      account('3', 'console', []),
    ], alone);

    expect(moved(plan)).toEqual({ 1: 'site:a' });
  });

  it('leaves an account used on two unrelated sites where both still see it', () => {
    expect(moved(AccountScopePlan.for([account('1', 'console', ['a', 'b'])], alone))).toEqual({});
  });

  it('moves the sites’ people into their circle, the shared account included', () => {
    const plan = AccountScopePlan.for([account('1', 'site:a', ['a']), account('2', 'site:b', ['b']), account('3', 'console', ['a', 'b'])], joined);

    expect(moved(plan)).toEqual({ 1: 'circle:c', 2: 'circle:c', 3: 'circle:c' });
    expect(plan.clashes).toEqual([]);
  });

  it('names an email two sites of a new circle both have', () => {
    const plan = AccountScopePlan.for([
      account('1', 'site:a', ['a'], { email: 'same@example.com' }),
      account('2', 'site:b', ['b'], { email: 'Same@example.com' }),
    ], joined);

    expect(plan.clashes).toHaveLength(1);
  });

  it('takes an account back out with its site, and gives a shared one to the console', () => {
    const plan = AccountScopePlan.for([account('1', 'circle:c', ['a']), account('2', 'circle:c', ['a', 'b'])], alone);

    expect(moved(plan)).toEqual({ 1: 'site:a', 2: 'console' });
  });

  it('keeps a site-less account in a circle that still exists, and not in one that is gone', () => {
    expect(moved(AccountScopePlan.for([account('1', 'circle:c', [])], joined))).toEqual({});
    expect(moved(AccountScopePlan.for([account('1', 'circle:c', [])], alone))).toEqual({ 1: 'console' });
  });
});
