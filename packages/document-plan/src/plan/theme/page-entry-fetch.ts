import { AccountPageState } from '../../resolution/account-page-state';
import { SiteRevisionMemo } from '../../resolution/site-revision-memo';
import { ThemeDataPrefetcher } from './theme-data-prefetcher';

/**
 * An entry a theme or a plugin declared for a PAGE, whose payload is the same for anybody by contract. An account page
 * is drawn anew for each person, so there it is asked for as nobody and shared, instead of again on every visit.
 *
 * Apart from `ThemeDataPrefetcher` on purpose: the natively drawn document reads that class for the page's picture, and
 * the request's memo used here does not exist there.
 */
export class PageEntryFetch {
  private static readonly shared = SiteRevisionMemo.memo(
    (entryUrl: string, locale: string) => ThemeDataPrefetcher.fetchEntry(entryUrl, locale), (payload) => payload !== undefined, 'entry', true);

  static read(entryUrl: string, locale = ''): Promise<unknown | undefined> {
    return AccountPageState.isOpen() ? PageEntryFetch.shared(entryUrl, locale) : ThemeDataPrefetcher.fetchEntry(entryUrl, locale);
  }
}
