import { AccountRouteUtils, FileRoutePaths, RouteConstants, SystemConstants } from '@fromcode119/core/client';
import { IAccountRecordRequest } from '../../interfaces/account-record-request.interface';
import { RequestScope } from '../../request-scope';
import { ImpersonalVisitor } from '../../impersonal-visitor';
import { AccountPageState } from '../../resolution/account-page-state';
import { AccountSession } from '../../resolution/account-session';
import { FrontendConfigCache } from '../../resolution/frontend-config-cache';
import { ServerApi } from '../../server-api/server-api';
import { ServerApiHost } from '../../server-api/server-api-host';
import { AccountPageForesight } from './account-page-foresight';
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

  /** The framework's own records, by the sections that show them (every section for one the menu speaks from). A plugin's are declared in its manifest. */
  private static readonly OWN: ReadonlyArray<{ key: string; sections: readonly string[]; path: string }> = [
    { key: 'account:two-factor', sections: [PluginPagePrefetcher.EVERY_SECTION], path: SystemConstants.API_PATH.AUTH.TWO_FACTOR_STATUS },
    { key: 'account:features', sections: [PluginPagePrefetcher.EVERY_SECTION], path: `${RouteConstants.SEGMENTS.SYSTEM}${RouteConstants.SEGMENTS.FEATURES}` },
    { key: 'account:sessions', sections: ['security'], path: `${RouteConstants.SEGMENTS.AUTH}${RouteConstants.SEGMENTS.SESSIONS_ME}` },
    { key: 'account:shares', sections: [PluginPagePrefetcher.EVERY_SECTION], path: FileRoutePaths.myShares() },
    { key: 'account:email-preferences', sections: ['notifications'], path: `${RouteConstants.SEGMENTS.SYSTEM}${RouteConstants.SEGMENTS.EMAIL_PREFERENCES}` },
    { key: 'account:notification-preferences', sections: ['notifications'], path: `${RouteConstants.SEGMENTS.SYSTEM}${RouteConstants.SEGMENTS.NOTIFICATION_PREFERENCES}` },
  ];

  /** The section the account opens on when its address names none. */
  private static readonly FIRST_SECTION = 'overview';

  /** What the api answered this visitor for one section: `null` for an account that lives in a console. */
  private static readonly records = RequestScope.memo((section: string, locale: string): Promise<Record<string, unknown> | null> => AccountPagePrefetcher.gather(section, locale));

  /**
   * Asks for the section's records while the guard still asks who the visitor is. The api answers them by the visitor's
   * own session, exactly as it would after the guard, and nothing of it reaches a page before `opened`: a session the
   * guard refuses leaves the answers unread. A request with no session at all asks for nothing.
   */
  static async ahead(pathname: string, locale: string): Promise<void> {
    if (await ImpersonalVisitor.isSomebody()) await AccountPagePrefetcher.records(AccountPagePrefetcher.sectionOf(pathname), locale);
  }

  /** The same with the request itself, before the site's settings say which language and section its address means. */
  static async foresee(pathname: string, query: string): Promise<void> {
    if (!(await ImpersonalVisitor.isSomebody())) return;
    const expected = await AccountPageForesight.address(pathname, query);
    if (!expected) return;
    // Before the records: whether there is a session at all is what the page is certain by.
    void AccountSession.confirmed();
    await AccountPagePrefetcher.ahead(expected.path, expected.locale);
  }

  /** The guard confirmed this request's session: `pathname` is the account address asked for, `person` its probe's answer. */
  static opened(pathname: string, person: unknown): void {
    AccountPageState.confirm(AccountPagePrefetcher.sectionOf(pathname), person);
  }

  private static sectionOf(pathname: string): string {
    return AccountRouteUtils.parseSection(pathname) || AccountPagePrefetcher.FIRST_SECTION;
  }

  /** The page's own records; `{}` for every page that is not a confirmed account page. */
  static async read(locale = ''): Promise<Record<string, unknown>> {
    const { section, person } = AccountPageState.current();
    const records = section ? await AccountPagePrefetcher.records(section, locale) : null;
    // An account that lives in a console is only passed through here: none of its records belong on this page.
    return records ? { ...records, [AccountPagePrefetcher.SESSION_KEY]: { person } } : {};
  }

  private static async gather(section: string, locale: string): Promise<Record<string, unknown> | null> {
    const results: Record<string, unknown> = {};
    const [stays, records] = await Promise.all([
      AccountPagePrefetcher.staysHere(),
      AccountPagePrefetcher.pluginRecords(section, locale),
      ...AccountPagePrefetcher.OWN.filter((own) => own.sections.includes(section) || own.sections.includes(PluginPagePrefetcher.EVERY_SECTION)).map(async (own) => {
        const data = await ServerApi.serverFetchJson(own.path);
        if (data) results[own.key] = { query: '', data };
      }),
    ]);
    return stays ? { ...results, ...records } : null;
  }

  /**
   * The plugins' records. Which ones a section opens with is in the site's settings, and a page used to wait for those
   * before it asked for any of them. They seldom change, so the list this site had last is asked for at once; the
   * page's own settings then confirm it, and when they name another list, that one is asked for and used instead.
   */
  private static async pluginRecords(section: string, locale: string): Promise<Record<string, unknown>> {
    const read = (requests: readonly IAccountRecordRequest[]) => PluginPagePrefetcher.readAccount(requests, ServerApiHost.transport().internalBase(), locale);
    const expected = AccountPageForesight.requests(section);
    const early = expected && read(expected);
    const requests = PluginPagePrefetcher.accountRequests((await FrontendConfigCache.read())?.plugins, section);
    AccountPageForesight.learnRequests(section, requests);
    return early && JSON.stringify(expected) === JSON.stringify(requests) ? early : read(requests);
  }

  /** Whether this person's account is on this site and not in a console the page would send them on to. */
  private static async staysHere(): Promise<boolean> {
    const answer = await ServerApi.serverFetchJson(`${RouteConstants.SEGMENTS.AUTH}${RouteConstants.SEGMENTS.WORKSPACE_CONSOLE}`) as { stays?: unknown } | null;
    return answer?.stays === true;
  }
}
