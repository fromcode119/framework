import { PagePrefetch } from '@fromcode119/core/client';
import { Platform } from '@fromcode119/react-class-components';

/**
 * The signed-in person's own records that came inside this account page: who they are and what the opened section shows,
 * read by the server with their session before it drew the page. A panel takes its FIRST state from here, so the page
 * leaves the server with its real content and the browser's first render is the same one.
 *
 * They are the state of the account when the page was asked for. Once the person moves to another section or changes
 * something (`leave`), every panel asks the api again: a record on the page is never shown a second time.
 */
export class AccountPageRecords {
  private static readonly SESSION = 'account:session';
  private static left = false;
  private static drawn = false;

  /** The answer of the record's own endpoint, or null when the page came without it. */
  static read<T = any>(key: string): T | null { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (Platform.isBrowser && AccountPageRecords.left) return null;
    return (PagePrefetch.get(key) as { data?: T } | null)?.data ?? null;
  }

  /** Set when the server confirmed the session and that the account is on this site; `person` is null for one with no record yet. */
  static session(): { person: Record<string, any> | null } | null { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (Platform.isBrowser && AccountPageRecords.left) return null;
    return (PagePrefetch.get(AccountPageRecords.SESSION) as { person: Record<string, any> | null } | null) ?? null; // eslint-disable-line @typescript-eslint/no-explicit-any
  }

  /** The page's records are no longer what is true now. Browser only: a server process draws many people's pages. */
  static leave(): void {
    if (Platform.isBrowser) AccountPageRecords.left = true;
  }

  /**
   * The time zone a panel writes its dates in: UTC for the page's first draw, which the server and the browser must
   * write the same, and the person's own (undefined) from the moment the page is live.
   */
  static timeZone(): string | undefined {
    return Platform.isBrowser && AccountPageRecords.drawn ? undefined : 'UTC';
  }

  /** The browser has taken the page over. */
  static live(): void {
    if (Platform.isBrowser) AccountPageRecords.drawn = true;
  }

  /** The page object the records belong to: one per drawn page on the server, one for the visit in the browser. */
  static page(): object {
    return PagePrefetch.all();
  }
}
