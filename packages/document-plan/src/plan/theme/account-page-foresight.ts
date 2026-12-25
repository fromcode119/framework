import { CookieConstants } from '@fromcode119/core/client';
import { IAccountRecordRequest } from '../../interfaces/account-record-request.interface';
import { RequestScope } from '../../request-scope';

/**
 * What an account address led to last time on this site, so the page's records are asked for with the request and not
 * after the site's settings: which section it opens, in which language, and which records the plugins declare for it.
 *
 * It is a guess that costs nothing when wrong. The request still works all three out from the settings it reads, and
 * what was asked on a guess that no longer holds is left unread. Kept are addresses, languages and routes from the
 * plugins' manifests: nothing a person's page contained.
 */
export class AccountPageForesight {
  private static readonly MAX = 1000;
  /** An address or a header longer than any browser's own is not worth remembering. */
  private static readonly MAX_KEY = 512;

  private static readonly addresses = new Map<string, { path: string; locale: string }>();
  private static readonly lists = new Map<string, readonly IAccountRecordRequest[]>();

  /** The account path and the language `pathname` last led this kind of visitor to; null when it never did. */
  static async address(pathname: string, query: string): Promise<{ path: string; locale: string } | null> {
    return AccountPageForesight.addresses.get(await AccountPageForesight.visit(pathname, query)) ?? null;
  }

  static async learnAddress(pathname: string, query: string, path: string, locale: string): Promise<void> {
    AccountPageForesight.keep(AccountPageForesight.addresses, await AccountPageForesight.visit(pathname, query), { path, locale });
  }

  static requests(section: string): readonly IAccountRecordRequest[] | undefined {
    return AccountPageForesight.lists.get(AccountPageForesight.onSite(section));
  }

  static learnRequests(section: string, requests: readonly IAccountRecordRequest[]): void {
    AccountPageForesight.keep(AccountPageForesight.lists, AccountPageForesight.onSite(section), requests);
  }

  /** Everything the language of a page is decided by, besides the site's settings. */
  private static async visit(pathname: string, query: string): Promise<string> {
    const visitor = RequestScope.context();
    const [cookie, accepted] = visitor ? await Promise.all([visitor.cookie(CookieConstants.LOCALE), visitor.header('accept-language')]) : ['', ''];
    return AccountPageForesight.onSite(JSON.stringify([pathname, query, cookie || '', accepted || '']));
  }

  /** '' for a request that shares nothing with the site's others (a preview). */
  private static onSite(name: string): string {
    const site = RequestScope.siteKey();
    return site ? `${site} ${name}` : '';
  }

  private static keep<T>(kept: Map<string, T>, key: string, value: T): void {
    if (!key || key.length > AccountPageForesight.MAX_KEY) return;
    kept.delete(key);
    kept.set(key, value);
    if (kept.size > AccountPageForesight.MAX) kept.delete(kept.keys().next().value as string);
  }

  /** Test seam. */
  static reset(): void {
    AccountPageForesight.addresses.clear();
    AccountPageForesight.lists.clear();
  }
}
