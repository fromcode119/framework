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
    expect((await headersFor({ [CookieConstants.VISITOR_PASS]: 'p.s' })).cookie).toBe(`${CookieConstants.VISITOR_PASS}=p.s`);
    expect((await headersFor({})).cookie).toBeUndefined();
  });
});
