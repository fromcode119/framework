/**
 * Whether `/system/frontend` carries the console's navigation.
 *
 * The console reads its menu from this payload, so an operator's request gets it. A visitor's request on
 * the site's own host never does: nothing on a storefront reads it, and the storefront inlines this
 * payload into every page — so every page of every site listed each console screen's path, label and
 * permission. Search engines read those paths as links and crawled them (`/users`, `/plugins`,
 * `/cms/posts`…), all of which answer 404 on a site's host.
 */
export class FrontendMetadataMenuPolicy {
  static readonly STOREFRONT_SURFACE = 'storefront';

  /** @param surface how the request was bound to its site (`req.tenantSurface`). */
  static resolve<T>(surface: string | undefined, menu: T[]): T[] {
    return surface === FrontendMetadataMenuPolicy.STOREFRONT_SURFACE ? [] : menu;
  }
}
