import { describe, expect, it } from 'vitest';
import { SitePublicAddress } from '@fromcode119/core';
import { SitePathMarkup } from '@cli/services/gateway/site-path/site-path-markup';

const site = { address: SitePublicAddress.read('example.com/de')!, siteHost: 'de.example.com', publicHost: 'example.com' };

describe('the cookies of a site shown under a path', () => {
  it.each([
    ['a=1; Path=/; SameSite=Lax', 'a=1; Path=/de; SameSite=Lax'],
    ['a=1; Domain=.example.com; Path=/', 'a=1; Path=/de'],
    // A cookie kept for one address of the site (a started sign-in) is sent to that address, not to the host's own.
    ['s=1; Max-Age=600; Path=/api/auth/sso/google/callback; HttpOnly', 's=1; Max-Age=600; Path=/de/api/auth/sso/google/callback; HttpOnly'],
    ['s=1; Path=/de/account', 's=1; Path=/de/account'],
  ])('%s', (sent, kept) => expect(SitePathMarkup.cookie(sent, site)).toBe(kept));
});
