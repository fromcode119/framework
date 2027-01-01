import { describe, expect, it } from 'vitest';
import { CookieConstants } from '@fromcode119/core/client';
import { RequestScope, ServerApi } from '@fromcode119/document-plan';
import '@/lib/server-api/server-api';

/** Without it the api answers the page as for nobody, and whoever takes part in a comparison sees the usual site. */
describe('the api calls behind a page', () => {
  const headersFor = (cookies: Record<string, string>) => RequestScope.runAs(
    { cookie: async (name: string) => cookies[name] ?? '', header: async () => '' } as never,
    () => ServerApi.buildForwardedAuthHeaders(),
  );

  it('carry the pass of a visitor who takes part, and nothing for one who does not', async () => {
    const pass = `${'p'.repeat(22)}.${'0'.repeat(64)}`;
    expect((await headersFor({ [CookieConstants.VISITOR_PASS]: pass })).cookie).toBe(`${CookieConstants.VISITOR_PASS}=${pass}`);
    expect((await headersFor({})).cookie).toBeUndefined();
  });

  it('carry no other cookie hidden in the value of one', async () => {
    const hidden = `; ${CookieConstants.CLIENT_AUTH_TOKEN}=somebody`;
    const pass = `${'p'.repeat(22)}.${'0'.repeat(64)}`;
    expect((await headersFor({ [CookieConstants.VISITOR_PASS]: hidden })).cookie).toBeUndefined();
    expect((await headersFor({ [CookieConstants.VISITOR_PASS]: pass + hidden })).cookie).toBeUndefined();
    expect((await headersFor({ [CookieConstants.SITE_PREVIEW]: `x${hidden}` })).cookie).not.toContain(';');
  });
});
