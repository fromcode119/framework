import { describe, expect, it } from 'vitest';
import { ConsoleEntryRule } from '@/lib/tenants/console-entry-rule';
import { ConsoleEntryStep } from '@/lib/tenants/enums/console-entry-step.enum';

describe('ConsoleEntryRule', () => {
  const owner = { onPlatform: false, canManagePlatform: true, fresh: false };
  const next = (response: Record<string, unknown>, page: Partial<typeof owner> = {}) => {
    const { step, siteId } = ConsoleEntryRule.next({ multiTenant: true, locked: false, ...response }, { ...owner, ...page });
    return [step, siteId];
  };

  it('stays where it is in a site, and on a platform page over one', () => {
    expect(next({ site: 'a' })).toEqual([ConsoleEntryStep.STAY, '']);
    expect(next({ site: 'a', addressSite: 'b' }, { onPlatform: true, fresh: true })).toEqual([ConsoleEntryStep.STAY, '']);
  });

  it("enters the address's site when opened fresh there, never on a page reached from inside", () => {
    expect(next({ site: 'a', addressSite: 'b' }, { fresh: true })).toEqual([ConsoleEntryStep.ENTER, 'b']);
    expect(next({ site: 'a', addressSite: 'b' })).toEqual([ConsoleEntryStep.STAY, '']);
    expect(next({ site: 'a', addressSite: 'a' }, { fresh: true })).toEqual([ConsoleEntryStep.STAY, '']);
  });

  it('enters the suggested site when the session stands in none, never the platform alone', () => {
    expect(next({ site: null, suggested: 'a' })).toEqual([ConsoleEntryStep.ENTER, 'a']);
    expect(next({ site: null, suggested: 'a' }, { onPlatform: true })).toEqual([ConsoleEntryStep.ENTER, 'a']);
  });

  it("opens the platform's pages over the site a session stepped out of", () => {
    expect(next({ site: null, suggested: 'a', left: 'a' })).toEqual([ConsoleEntryStep.ENTER_AND_OPEN_PLATFORM, 'a']);
    expect(next({ site: null, suggested: 'a', left: 'a' }, { canManagePlatform: false })).toEqual([ConsoleEntryStep.ENTER, 'a']);
  });

  it("keeps the platform's pages from a site's administrator and from an address bound to one site", () => {
    expect(next({ site: 'a' }, { onPlatform: true, canManagePlatform: false })).toEqual([ConsoleEntryStep.OPEN_SITE, '']);
    expect(next({ site: 'a', locked: true }, { onPlatform: true })).toEqual([ConsoleEntryStep.OPEN_SITE, '']);
  });

  it('never moves a console bound to one site', () => {
    expect(next({ site: 'a', locked: true, addressSite: 'b' }, { fresh: true })).toEqual([ConsoleEntryStep.STAY, '']);
    expect(next({ site: null, locked: true })).toEqual([ConsoleEntryStep.STAY, '']);
  });

  it('with no site at all, sends the owner to add one and tells anyone else', () => {
    expect(next({ site: null })).toEqual([ConsoleEntryStep.ADD_SITE, '']);
    expect(next({ site: null }, { onPlatform: true })).toEqual([ConsoleEntryStep.STAY, '']);
    expect(next({ site: null }, { canManagePlatform: false })).toEqual([ConsoleEntryStep.NO_SITE, '']);
  });

  it('has nothing to do without tenancy, where a platform address means the plain one', () => {
    expect(next({ multiTenant: false })).toEqual([ConsoleEntryStep.STAY, '']);
    expect(next({ multiTenant: false }, { onPlatform: true })).toEqual([ConsoleEntryStep.OPEN_SITE, '']);
  });
});
