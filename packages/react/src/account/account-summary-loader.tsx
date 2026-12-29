import { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { RouteConstants } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountAuthClient } from '@react/account/auth-client';
import { AccountSummaryStore } from '@react/account/account-summary-store';
import { ISlotComponent } from '@react/interfaces/slot-component.interface';
import { AccountPageRecords } from '@react/account/account-page-records';
import { IAccountOverviewStatContext } from '@react/account/interfaces/account-overview-stat-context.interface';
import { AccountFilesSummary } from '@react/account/account-files-summary';
import { IAccountSummaries } from '@react/account/interfaces/account-summaries.interface';

/**
 * Fills {@link AccountSummaryStore} once per account page. Every `account.overview.stats` contributor
 * may also expose `loadSummaries(context)`; the framework adds its own sections: sign-in security, from
 * the two-factor status it owns, and files, from the sources registered for them (`fileSources`). Renders nothing. A contributor that fails drops only its summaries.
 *
 * On a page that came with the person's records it first fills the store from them (`readSummaries`), in its render:
 * it is the menu's first child, so everything after it draws with the counts. It asks the api only for what is missing.
 */
export class AccountSummaryLoader extends PluginComponent {
  @prop declare contributors: ISlotComponent[];
  /** The `account.files.sources` slot. */
  @prop declare fileSources?: ISlotComponent[];
  static readonly TWO_FACTOR_RECORD = 'account:two-factor';
  private mounted = false;
  private opened = false;
  private complete = false;
  /** How many contributors and file sources the last answers were asked of. */
  private asked = 0;
  private stopReload: (() => void) | null = null;
  /** What each contributor answered, so one that registers late does not make the others ask again. */
  private readonly answers = new Map<unknown, Promise<IAccountSummaries | null>>();

  componentDidMount(): void {
    this.mounted = true;
    this.stopReload = AccountSummaryStore.onReload(() => {
      this.answers.clear();
      void this.load();
    });
    if (!this.complete) void this.load();
  }

  componentDidUpdate(): void {
    // Plugin bundles register late; load again when the contributor set grows.
    if (this.asked === this.registered()) return;
    // The files are counted across all their sources, so a new source makes them a new question.
    this.answers.delete(AccountFilesSummary);
    void this.load();
  }

  private registered(): number {
    return (this.contributors || []).length + (this.fileSources || []).length;
  }

  componentWillUnmount(): void {
    this.mounted = false;
    this.stopReload?.();
  }

  private attempt(source: unknown, fn: () => any): Promise<IAccountSummaries | null> {
    const asked = this.answers.get(source);
    if (asked) return asked;
    const answer = (async () => { try { return (await fn()) || null; } catch { return null; } })();
    this.answers.set(source, answer);
    return answer;
  }

  private async security(): Promise<IAccountSummaries | null> {
    return this.securityOf(await AccountAuthClient.of(this.api).get(RouteConstants.SEGMENTS.TWO_FACTOR_STATUS, { silent: true }));
  }

  private securityOf(status: any): IAccountSummaries | null {
    if (status == null) return null;
    const on = Boolean(status?.enabled ?? status?.twoFactorEnabled);
    const text = on
      ? this.t('account.overview.tiles.twoFactorOn', undefined, 'Two-factor sign-in: on')
      : this.t('account.overview.tiles.twoFactorOff', undefined, 'Two-factor sign-in: off');
    return { sections: { security: { text } } };
  }

  private async load(): Promise<void> {
    this.asked = this.registered();
    const asked = this.asked;
    const context = this.summaryContext();
    const entries = this.entries();
    const parts = await Promise.all([
      this.attempt(AccountSummaryLoader, () => this.security()),
      this.attempt(AccountFilesSummary, () => AccountFilesSummary.load(this.fileSources, context)),
      ...entries.map((entry) => this.attempt(entry.component, () => (entry.component as any)?.loadSummaries?.(context))),
    ]);
    // A set that grew meanwhile is being asked again; its answers are the whole ones.
    if (this.mounted && asked === this.asked) AccountSummaryStore.set(parts.filter((part): part is IAccountSummaries => part != null));
  }

  private entries(): ISlotComponent[] {
    return [...(this.contributors || [])].sort((a, b) => (a.priority || 0) - (b.priority || 0));
  }

  private summaryContext(): IAccountOverviewStatContext {
    return { namespace: (ns: string) => this.namespace(ns), api: this.api, t: this.t, record: (key: string) => this.accountRecord(key) };
  }

  private openFromPage(): void {
    this.opened = true;
    this.asked = this.registered();
    if (!AccountPageRecords.session()) return;
    const context = this.summaryContext();
    const answers = [
      this.securityOf(this.accountRecord(AccountSummaryLoader.TWO_FACTOR_RECORD)),
      AccountFilesSummary.read(this.fileSources, context),
      ...this.entries().map((entry) => {
        const contributor = entry.component as any; // eslint-disable-line @typescript-eslint/no-explicit-any
        return contributor?.loadSummaries ? contributor.readSummaries?.(context) ?? null : {};
      }),
    ];
    this.complete = answers.every((answer) => answer != null);
    AccountSummaryStore.open(answers.filter((answer): answer is IAccountSummaries => answer != null), this.complete);
  }

  render(): ReactNode {
    if (!this.opened) this.openFromPage();
    else if (this.asked !== this.registered()) AccountSummaryStore.await();
    return null;
  }
}
