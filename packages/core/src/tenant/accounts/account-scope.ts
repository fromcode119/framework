/**
 * Whose account a row in `users` is: the console's, one circle's, or one site's. An email is unique
 * within a scope, so two sites that share nothing can each have their own account for it.
 */
export class AccountScope {
  /** People who enter the console, and accounts used on several sites that share no circle. */
  static readonly CONSOLE = 'console';

  /** Whether the account is shared by the sites of a circle. */
  static isCircle(scope: unknown): boolean {
    return String(scope ?? '').startsWith('circle:');
  }

  /** The scope a site's own people live in: its circle's when it has one, its own otherwise. */
  static forSite(siteId: string, circleId: string): string {
    return circleId ? `circle:${circleId}` : `site:${siteId}`;
  }
}
