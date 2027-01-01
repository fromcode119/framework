export interface IRequestStore {
  /**
   * The locale this work is being done in.
   *
   * Optional because a SCHEDULED run genuinely has none — there is no request and no visitor to
   * have a preference. Both readers already fall back to the configured locale, which is where a
   * default belongs; filling this with an invented "en" would put one in code instead.
   */
  locale?: string;
  /**
   * The tenant this request belongs to.
   *
   * Absent means NO tenant — never "all tenants" and never a default. Resolved once per request
   * from the Host header; see ServerMiddlewareSetup.
   */
  tenantId?: string;
  /**
   * The bound SITE's own default locale (Settings → Localization), when it has one. What
   * `context.i18n.defaultLocale()` answers for work done on a site's behalf; absent in the platform scope
   * and for a site that set none, where the platform's applies.
   */
  siteLocale?: string;
  /**
   * The signed-in user on whose behalf a collection write runs — set by the REST write path around
   * the write, so the collection hooks it fires can tell who is acting. Absent for work nobody asked
   * for (a scheduled run, a boot task): there is no actor then, and none is invented.
   */
  user?: Record<string, unknown>;
  /**
   * The console origin (`scheme://host[:port]`) the operator's browser is on, for an admin-console
   * request — read from the browser's own `Origin` (or `Referer`) header when the request was bound.
   *
   * A site can be worked on from the platform console with the site picked in the scope switch, from
   * a workspace's console, or from the site's own console host; the tenant record cannot tell which
   * one this operator used. A link that must bring them BACK (an OAuth round trip) needs that answer.
   * Absent for storefront, api-key and background work.
   */
  adminOrigin?: string;
  /**
   * The id of the account whose session made this request — recorded after authentication
   * (`SessionUserContextMiddleware`), whatever the request goes on to do. Unlike {@link user} it is not
   * an actor for collection hooks: it answers "who is at this browser", for work that must be finished
   * by the same person who started it (a `context.platform` connection). Absent when nobody is signed in.
   */
  sessionUserId?: string;
  /**
   * The random number a browser was given once its visitor agreed to be counted (`VisitorPass`). It says
   * nothing about the person; it only keeps them on the same side of a share or a comparison. Absent for
   * everybody who did not agree, who is then shown the usual site.
   */
  visitorPass?: string;
  [key: string]: any;
}
