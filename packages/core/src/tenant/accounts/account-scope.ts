/**
 * Whose account a row in `users` is: the console's, one circle's, or one site's. An email is unique
 * within a scope, so two sites that share nothing can each have their own account for it.
 */
export class AccountScope {
  /** People who enter the console, and accounts used on several sites that share no circle. */
  static readonly CONSOLE = 'console';

  /**
   * Marks a site whose data the person had erased: the circle no longer signs them in there by itself.
   * The site is in the key, because an account's `user:…` rows are the platform's, shared by all sites.
   */
  static leftSiteKey(userId: string | number, siteId: string): string {
    return `user:${userId}:left_site:${siteId}`;
  }

  /** Whether the account is shared by the sites of a circle. */
  static isCircle(scope: unknown): boolean {
    return String(scope ?? '').startsWith('circle:');
  }

  /** The scope a site's own people live in: its circle's when it has one, its own otherwise. */
  static forSite(siteId: string, circleId: string): string {
    return circleId ? `circle:${circleId}` : `site:${siteId}`;
  }
}
