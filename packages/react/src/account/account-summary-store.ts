import { IAccountSummaries } from '@react/account/interfaces/account-summaries.interface';
import { AccountPageRecords } from '@react/account/account-page-records';
import { IAccountSectionSummary } from '@react/account/interfaces/account-section-summary.interface';

/**
 * The one copy of the account summaries for the page, shared by the menu, the person block and the
 * overview tiles so each section's count is fetched once, not once per place it appears. Loaded by
 * {@link AccountSummaryLoader}; read by anyone through `subscribe`.
 */
export class AccountSummaryStore {
  /** What the loader fetched in this browser. Never set on the server, where it would outlive the person it is about. */
  private static current: IAccountSummaries | null = null;
  /** What the page itself came with, kept per drawn page: two people's pages never share an entry. */
  private static readonly onPage = new WeakMap<object, IAccountSummaries>();
  /** The drawn pages whose own records answered every contributor. */
  private static readonly settledPages = new WeakSet<object>();
  /** Browser only: every contributor registered so far has answered or failed. Null until the loader first says. */
  private static answered: boolean | null = null;
  private static readonly listeners = new Set<() => void>();
  private static readonly reloaders = new Set<() => void>();

  static get(): IAccountSummaries {
    return AccountSummaryStore.current ?? AccountSummaryStore.onPage.get(AccountPageRecords.page()) ?? {};
  }

  /** The summaries made of the page's own records, for the page's first draw; `complete` when no contributor is left to ask. */
  static open(parts: IAccountSummaries[], complete = false): void {
    AccountSummaryStore.onPage.set(AccountPageRecords.page(), AccountSummaryStore.merge(parts));
    if (complete) AccountSummaryStore.settledPages.add(AccountPageRecords.page());
  }

  /** Whether a section without a summary is one nobody could tell about, and not one whose answer is on its way. */
  static settled(): boolean {
    return AccountSummaryStore.answered ?? AccountSummaryStore.settledPages.has(AccountPageRecords.page());
  }

  /** A contributor registered after the others answered: its sections wait for it. Called in the browser only. */
  static await(): void {
    AccountSummaryStore.answered = false;
  }

  static section(key: string): IAccountSectionSummary | undefined {
    return AccountSummaryStore.get().sections?.[key];
  }

  static subscribe(listener: () => void): () => void {
    AccountSummaryStore.listeners.add(listener);
    return () => { AccountSummaryStore.listeners.delete(listener); };
  }

  /** Registers the loader that refetches the summaries; returns the unregister call. */
  static onReload(reloader: () => void): () => void {
    AccountSummaryStore.reloaders.add(reloader);
    return () => { AccountSummaryStore.reloaders.delete(reloader); };
  }

  /**
   * Asks for fresh summaries — called by a panel after it adds or removes something, so the menu
   * count and the overview line follow the change instead of waiting for the next page load.
   */
  static readonly reload = (): void => {
    AccountPageRecords.leave();
    AccountSummaryStore.reloaders.forEach((reloader) => reloader());
  };

  static set(parts: IAccountSummaries[]): void {
    AccountSummaryStore.current = AccountSummaryStore.merge(parts);
    AccountSummaryStore.answered = true;
    AccountSummaryStore.listeners.forEach((listener) => listener());
  }

  /** Merge the answers in order; a later contributor adds to a section, it never erases one. */
  private static merge(parts: IAccountSummaries[]): IAccountSummaries {
    const merged: IAccountSummaries = { sections: {} };
    for (const part of parts) {
      if (!part) continue;
      if (part.who && !merged.who) merged.who = part.who;
      for (const [key, summary] of Object.entries(part.sections || {})) {
        merged.sections![key] = { ...merged.sections![key], ...summary };
      }
    }
    return merged;
  }
}
