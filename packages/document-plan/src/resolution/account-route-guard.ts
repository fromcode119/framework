import { AccountRouteUtils, RouteConstants } from '@fromcode119/core/client';
import { DocumentRedirect } from '../document-redirect';
import { AccountPagePrefetcher } from '../plan/theme/account-page-prefetcher';
import { AccountSession } from './account-session';

/**
 * Server-side authentication gate for the account area.
 *
 * The account shell is client-rendered and code-split, so for a long time the ONLY thing standing
 * between a signed-out visitor and the whole account was a client component. That gate lived inside
 * the framework's default shell, which meant a theme registering its own `account.shell` replaced the
 * layout and silently took the authentication with it: `/account`, `/account/orders`,
 * `/account/email-preferences` all answered 200 to a guest, painting every section name — and with
 * them the installed plugin set — with no redirect.
 *
 * The client gate still exists and still matters (it catches in-app navigation, which never reaches
 * the server, and a session that expires mid-visit). This is the layer that makes a guest never
 * receive the markup in the first place: the redirect happens before any HTML is produced, so there
 * is no chrome to flash and no layout to jump.
 *
 * Costs one API round-trip, on account paths only. The catch-all is already per-request dynamic
 * (`await connection()`), so reading the visitor's cookie here surrenders no caching.
 */
export class AccountRouteGuard {
  /**
   * Whether a path belongs to the account area. Keyed off {@link AccountRouteUtils}, the declared
   * single source of truth for the account URL shape — never a `/account` literal, so a platform that
   * moves the account moves this gate with it.
   */
  static covers(pathname: string): boolean {
    const base = AccountRouteUtils.base().replace(/\/+$/, '');
    const path = `/${String(pathname || '').trim().replace(/^\/+/, '')}`.replace(/\/+$/, '') || '/';
    return path === base || path.startsWith(`${base}/`);
  }

  /**
   * Redirect a signed-out visitor to the login page. A no-op for every path outside the account and
   * for a visitor whose session the API confirms.
   *
   * `returnTo` is the URL the visitor actually asked for (locale prefix and all), so signing in lands
   * them where they were going rather than on the account index.
   */
  static async enforce(pathname: string, returnTo: string): Promise<void> {
    if (!AccountRouteGuard.covers(pathname)) return;
    const session = await AccountSession.confirmed();
    if (session) {
      AccountPagePrefetcher.opened(pathname, session.person);
      return;
    }
    // Outside any try/catch: a `DocumentRedirect` signals by throwing, and swallowing that turns the gate off.
    throw new DocumentRedirect(`${RouteConstants.SEGMENTS.LOGIN}?next=${encodeURIComponent(returnTo)}`, false);
  }
}
