import { ComponentType, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { AccountRouteUtils, RuntimeLocationUtils } from '@fromcode119/core/client';
import { AccountSection, AccountSectionRegistry, AccountSectionVisibility, AccountSummaryLoader, AccountSummaryStore, AccountTranslations, PluginRuntimeContext, PluginRuntimeValue, SlotsContext } from '@fromcode119/react';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { Tabs } from '@/components/ui/view/tabs.client';
import { Loader } from '@/components/ui/view/loader.client';
import { RouteParamsPage } from '@/components/view/route-params-page.client';
import { HostInfoClient } from '@/lib/tenants/host-info-client';
import { ConsoleAccountRuntime } from '@/lib/account/console-account-runtime';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The person's account with the site whose customers' console this is — subscription, support,
 * profile, sign-in and the rest — in the console's own look. The site's account page sends a console
 * user here (`/account/<section>` on the site redirects to the same path in its console), so the two
 * share one address scheme and a bookmarked section keeps working.
 *
 * Only a customers' console has one: on any other console host this route says so and shows nothing.
 */
export class ConsoleAccountPage extends RouteParamsPage<{ section?: string[] }> {
  /** `null` while asking, `false` on a host that holds no account. */
  @state private siteRuntime: ConsoleAccountRuntime | null | false = null;
  @state private section = '';
  /** The console's plugin runtime, which the site's runtime is made from. */
  private outer: PluginRuntimeValue | null = null;

  protected routeResolved(route: { section?: string[] }): void {
    this.section = String(route.section?.[0] || '').toLowerCase();
  }

  protected beforeRoute(): void {
    // Which sections have a tab depends on what each of them says it holds.
    this.subscribe((onChange) => AccountSummaryStore.subscribe(onChange));
    void this.open();
  }

  private async open(): Promise<void> {
    AccountTranslations.register();
    const outer = this.outer;
    const runtime = outer && (await HostInfoClient.accountHost()) ? await ConsoleAccountRuntime.open(outer).catch(() => false as const) : false;
    if (this.mounted) this.siteRuntime = runtime;
  }

  @bound private show(section: string): void {
    this.section = section;
    this.router.push(RuntimeLocationUtils.toAdminPath(AccountRouteUtils.sectionPath(section)));
  }

  /** A panel's own link to another section: switched here, like the tabs, instead of a full page load. */
  @bound private navigate(event: ReactMouseEvent<HTMLAnchorElement>, section: string): void {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.show(section);
  }

  render(): ReactNode {
    return (
      <PluginRuntimeContext.context.Consumer>
        {(outer) => { this.outer = outer as PluginRuntimeValue; return this.renderAccount(); }}
      </PluginRuntimeContext.context.Consumer>
    );
  }

  private renderAccount(): ReactNode {
    const runtime = this.siteRuntime;
    const title = AdminI18n.t('shell.account.account');
    if (runtime === null) return <div className="p-12"><Loader /></div>;
    if (runtime === false) {
      return (
        <div className="flex flex-col h-full">
          <CompactPageHeader theme={this.theme} title={title} />
          <p className="py-6 fc-console-account-none">{AdminI18n.t('shell.account.notHere')}</p>
        </div>
      );
    }
    const value = runtime.over(this.outer as PluginRuntimeValue);
    return (
      <PluginRuntimeContext.context.Provider value={value}>
        <SlotsContext.Context.Consumer>
          {(slots) => (
            <>
              {/* The counts and the greeting the overview and the sections show come from these. */}
              <AccountSummaryLoader contributors={slots?.['account.overview.stats'] || []} fileSources={slots?.['account.files.sources'] || []} />
              {this.renderSections(AccountSectionRegistry.buildAll(slots?.['account.panels'], value.globalSettings), value, title)}
            </>
          )}
        </SlotsContext.Context.Consumer>
      </PluginRuntimeContext.context.Provider>
    );
  }

  private renderSections(sections: AccountSection[], runtime: PluginRuntimeValue, title: string): ReactNode {
    const t = (key: string) => runtime.translation?.t?.(key, undefined, key) ?? key;
    const active = AccountSectionRegistry.resolve(sections, this.section) || sections[0];
    const description = active?.descriptionKey ? runtime.translation?.t?.(active.descriptionKey, undefined, '') : '';
    return (
      <div className="flex flex-col h-full">
        <CompactPageHeader theme={this.theme} title={title} subtitle={description || undefined} />
        <Tabs variant="second" label={title} value={active?.key || ''} onChange={this.show} tabs={AccountSectionVisibility.listed(sections, active?.key || '').map((section) => ({ id: section.key, label: t(section.labelKey) }))} />
        <div className="py-6 w-full pb-24 fc-console-account fc-acct-tokens">
          {(active?.items || []).map((item, index) => {
            const Panel = item?.component as ComponentType<any> | undefined;
            return Panel ? (
              <Panel key={`${item.pluginSlug || 'p'}-${index}`} section={active.key} sections={sections}
                navigate={(event: ReactMouseEvent<HTMLAnchorElement>, key: string) => this.navigate(event, key)}
                summariesChanged={AccountSummaryStore.reload} />
            ) : null;
          })}
        </div>
      </div>
    );
  }
}
