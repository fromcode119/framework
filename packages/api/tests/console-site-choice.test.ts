import { describe, expect, it } from 'vitest';
import { ConsoleSiteChoice } from '@api/controllers/auth/console-site-choice';
import { LoginTenantChoice } from '@api/controllers/auth/login-tenant-choice';

describe('the site a console opens on', () => {
  const site = (id: string, isWorkspace = false) => ({ id, isWorkspace });

  it("is the address's own, then the last one worked in, then the first", () => {
    const sites = [site('a'), site('b'), site('c')];
    expect(ConsoleSiteChoice.choose({ sites, addressSiteId: 'c', visited: ['b'] })).toBe('c');
    expect(ConsoleSiteChoice.choose({ sites, visited: ['gone', 'b'] })).toBe('b');
    expect(ConsoleSiteChoice.choose({ sites, visited: [] })).toBe('a');
  });

  it('ignores an address whose site the account does not administer', () => {
    expect(ConsoleSiteChoice.choose({ sites: [site('a')], addressSiteId: 'other', visited: [] })).toBe('a');
    expect(ConsoleSiteChoice.choose({ sites: [], addressSiteId: 'other', visited: ['other'] })).toBeUndefined();
  });

  it('enters a workspace by itself only when nothing else can be entered', () => {
    expect(ConsoleSiteChoice.choose({ sites: [site('hub', true), site('a')], visited: ['hub'] })).toBe('a');
    expect(ConsoleSiteChoice.choose({ sites: [site('hub', true)], visited: [] })).toBe('hub');
  });

  it('remembers the last few visits, newest first, each once', () => {
    expect(ConsoleSiteChoice.visit(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(ConsoleSiteChoice.visit(['1', '2', '3', '4', '5'], '6')).toEqual(['6', '1', '2', '3', '4']);
    expect(ConsoleSiteChoice.visited('not json')).toEqual([]);
    expect(ConsoleSiteChoice.visited(null)).toEqual([]);
  });

  it('decides a sign-in to the console, after a host bound to one site and a storefront', () => {
    const base = { mayEnterStorefront: false, administeredIds: ['a', 'b'], consoleSiteId: 'b' };
    expect(LoginTenantChoice.choose(base)).toBe('b');
    expect(LoginTenantChoice.choose({ ...base, workspaceId: 'hub' })).toBe('hub');
    expect(LoginTenantChoice.choose({ ...base, storefrontId: 'shop', mayEnterStorefront: true })).toBe('shop');
  });
});
