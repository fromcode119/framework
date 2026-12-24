import { AccountRouteUtils, FileRoutePaths, RouteConstants, SystemConstants } from '@fromcode119/core/client';
import { RequestScope } from '../../request-scope';
import { FrontendConfigCache } from '../../resolution/frontend-config-cache';
import { ServerApi } from '../../server-api/server-api';
import { ServerApiHost } from '../../server-api/server-api-host';
import { PluginPagePrefetcher } from './plugin-page-prefetcher';

/**
 * What a signed-in person's account page opens with: who they are, and the records of the section they opened, read
 * with their own session before the page is drawn. The page then leaves the server with its real content in it instead
 * of an empty frame that waits for the scripts and for one request per card.
 *
 * It exists only once the account's own guard has confirmed the session (`opened`), so a page for anybody else never
 * carries any of it. The page is this one person's: it is drawn for this request and never kept
 * (`DocumentCacheKey.cacheable` refuses every request with a session).
 *
 * The sections' records come from the plugins that own them (manifest `ui.pagePrefetch` entries with `account`).
 */
export class AccountPagePrefetcher {
  /** Whether the account stays on this page, and the person it belongs to. */
  static readonly SESSION_KEY = 'account:session';

  /** The framework's own records, by the sections that show them. A plugin's are declared in its manifest. */
  private static readonly OWN: ReadonlyArray<{ key: string; sections: readonly string[]; path: string }> = [
    { key: 'account:two-factor', sections: ['overview', 'security'], path: SystemConstants.API_PATH.AUTH.TWO_FACTOR_STATUS },
    { key: 'account:sessions', sections: ['security'], path: `${RouteConstants.SEGMENTS.AUTH}${RouteConstants.SEGMENTS.SESSIONS_ME}` },
    { key: 'account:shares', sections: ['files'], path: FileRoutePaths.myShares() },
    { key: 'account:email-preferences', sections: ['notifications'], path: `${RouteConstants.SEGMENTS.SYSTEM}${RouteConstants.SEGMENTS.EMAIL_PREFERENCES}` },
    { key: 'account:notification-preferences', sections: ['notifications'], path: `${RouteConstants.SEGMENTS.SYSTEM}${RouteConstants.SEGMENTS.NOTIFICATION_PREFERENCES}` },
  ];

  /** The section the account opens on when its address names none. */
  private static readonly FIRST_SECTION = 'overview';

  private static readonly page = RequestScope.memo((): { section: string; person: unknown } => ({ section: '', person: undefined }));

  private static readonly payload = RequestScope.memo((locale: string): Promise<Record<string, unknown>> => AccountPagePrefetcher.gather(locale));

  /** The guard confirmed this request's session: `pathname` is the account address asked for, `person` its probe's answer. */
  static opened(pathname: string, person: unknown): void {
    const page = AccountPagePrefetcher.page();
    page.section = AccountRouteUtils.parseSection(pathname) || AccountPagePrefetcher.FIRST_SECTION;
    page.person = person;
  }

  /** The page's own records; `{}` for every page that is not a confirmed account page. */
  static read(locale = ''): Promise<Record<string, unknown>> {
    return AccountPagePrefetcher.page().section ? AccountPagePrefetcher.payload(locale) : Promise.resolve({});
  }

  private static async gather(locale: string): Promise<Record<string, unknown>> {
    const { section, person } = AccountPagePrefetcher.page();
    const results: Record<string, unknown> = {};
    const config = await FrontendConfigCache.read();
    await Promise.all([
      AccountPagePrefetcher.staysHere().then((stays) => { if (stays) results[AccountPagePrefetcher.SESSION_KEY] = { person }; }),
      ...AccountPagePrefetcher.OWN.filter((own) => own.sections.includes(section)).map(async (own) => {
        const data = await ServerApi.serverFetchJson(own.path);
        if (data) results[own.key] = { query: '', data };
      }),
      PluginPagePrefetcher.prefetchAccount(config?.plugins, section, ServerApiHost.transport().internalBase(), results, locale),
    ]);
    // An account that lives in a console is only passed through here: none of its records belong on this page.
    return results[AccountPagePrefetcher.SESSION_KEY] ? results : {};
  }

  /** Whether this person's account is on this site and not in a console the page would send them on to. */
  private static async staysHere(): Promise<boolean> {
    const answer = await ServerApi.serverFetchJson(`${RouteConstants.SEGMENTS.AUTH}${RouteConstants.SEGMENTS.WORKSPACE_CONSOLE}`) as { stays?: unknown } | null;
    return answer?.stays === true;
  }
}
