/**
 * A session on a plugin's own page of a site, when the session was minted in another site.
 *
 * The admin tenant resolver binds such a request to the page's site only after checking that the account
 * is a member there, and records the session it accepted (`req.pluginPageSession`). The token is verified
 * against the site it names, for that account only, and the account acts with its roles on the page's site
 * and nothing the token carried for the other one.
 */
export class PluginPageSession {
  /** The session the resolver accepted for this request, or null. Admin requests only. */
  static of(req: any, isAdminContext: boolean): { userId: string; tenantId: string } | null {
    const page = isAdminContext ? req?.pluginPageSession : null;
    return page && typeof page.userId === 'string' ? page : null;
  }

  /**
   * The site the token must name: the session's own on a plugin page; a customers' console session acting on
   * its site's account is the console's own, bound to its workspace; else the request's site.
   */
  static expected(page: { tenantId: string } | null, consoleTenant: unknown, tenantId: string): { tenantId?: string } {
    const expected = page ? page.tenantId : consoleTenant ? String(consoleTenant) : tenantId;
    return expected ? { tenantId: expected } : {};
  }

  /** The verified account; a token of any other account than the one the resolver checked is refused. */
  static assertAccount<T>(page: { userId: string } | null, user: T): T {
    if (page && String((user as any)?.id ?? '') !== page.userId) throw new Error('Session belongs to another account');
    return user;
  }

  /**
   * The account as the page's site knows it. Its roles there were just resolved; what the token carried
   * for the site it was minted in — the permissions, the site-admin mark — says nothing about this one.
   */
  static onPageSite(page: unknown, user: any, tenantId: string): any {
    if (!page) return user;
    const { permissions, siteAdmin, ...account } = user;
    void permissions; void siteAdmin;
    return { ...account, tenantId };
  }
}
