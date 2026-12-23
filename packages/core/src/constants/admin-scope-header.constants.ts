/**
 * The console page a request comes from: one of the open site's own, or one of the platform's.
 *
 * The platform's pages are opened from inside a site and the site stays chosen: they have addresses of
 * their own under `PATH`, and every request such a page makes says so in the header. The session's site
 * does not move, so nothing is switched on the way in or on the way back, and two tabs may hold the two.
 *
 * It only ever takes the site AWAY from a request. What a person may do with no site bound is decided as
 * for any session standing outside every site: the platform's administrator keeps their rights, anyone
 * else holds none there, so a forged header gains nothing.
 */
export class AdminScopeHeaderConstants {
  static readonly NAME = 'X-Framework-Scope';
  /** The value a platform page sends. */
  static readonly PLATFORM = '@platform';
  /** Where the platform's pages live in the console, in front of the page's own route. */
  static readonly PATH = '/platform';

  /** Whether a console mount (`ConsoleMountConstants`) is the platform's pages. */
  static isPlatformMount(mount: string): boolean {
    return mount.endsWith(AdminScopeHeaderConstants.PATH);
  }

  /** The mount of the site's own pages, for a mount of either kind. */
  static siteMount(mount: string): string {
    return AdminScopeHeaderConstants.isPlatformMount(mount) ? mount.slice(0, -AdminScopeHeaderConstants.PATH.length) : mount;
  }

  /** The mount of the platform's pages, for a mount of either kind. */
  static platformMount(mount: string): string {
    return `${AdminScopeHeaderConstants.siteMount(mount)}${AdminScopeHeaderConstants.PATH}`;
  }
}
