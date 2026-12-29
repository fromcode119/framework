import { ReactNode } from 'react';
import { Reactor, prop } from '@fromcode119/react-class-components';
import { AccountRouteUtils } from '@fromcode119/core/client';
import { AccountClass } from '@react/account/account-class';
import { AccountNavCount } from '@react/account/account-nav-count';
import { AccountSection } from '@react/account/account-section';
import { AccountSectionIcons } from '@react/account/account-section-icons';
import { AccountSectionRegistry } from '@react/account/account-section-registry';
import { AccountSectionVisibility } from '@react/account/account-section-visibility';
import { AccountSummaryStore } from '@react/account/account-summary-store';
import { IAccountSectionNavigate } from '@react/account/interfaces/account-section-navigate.interface';

/**
 * The menu's entries, by group. A component of its own because which sections are listed depends on what the summary
 * loader, drawn just before it, read from the page: worked out in the shell's own render it would be one draw late.
 */
export class AccountNavList extends Reactor {
  declare props: Pick<AccountNavList, 'sections' | 'active' | 'query' | 'translate' | 'navigate'>;
  @prop declare sections: AccountSection[];
  @prop declare active: string;
  @prop declare query: string;
  @prop declare translate: (key: string, params?: any, fallback?: string) => string; // eslint-disable-line @typescript-eslint/no-explicit-any
  @prop declare navigate: IAccountSectionNavigate;

  componentDidMount(): void {
    this.subscribe((onChange) => AccountSummaryStore.subscribe(onChange));
  }

  /** Whether the label or description contains the search words; always when there are none. */
  private matches(section: AccountSection): boolean {
    const needle = this.query.trim().toLocaleLowerCase();
    if (!needle) return true;
    const label = this.translate(section.labelKey, undefined, section.labelKey);
    const description = this.translate(section.descriptionKey, undefined, '');
    return `${label} ${description}`.toLocaleLowerCase().includes(needle);
  }

  private renderEntry(section: AccountSection): ReactNode {
    const isActive = section.key === this.active;
    const href = AccountRouteUtils.sectionPath(section.key);
    return (
      <a
        key={section.key}
        href={href}
        onClick={(event) => this.navigate(event, section.key, href)}
        aria-current={isActive ? 'page' : undefined}
        className={AccountClass.of('navlink', isActive && 'active')}
      >
        <span className={AccountClass.of('navicon')} aria-hidden="true">{AccountSectionIcons.for(section.key, section.icon)}</span>
        <span className={AccountClass.of('navlabel')}>{this.translate(section.labelKey, undefined, section.labelKey)}</span>
        <AccountNavCount section={section.key} />
      </a>
    );
  }

  private renderGroups(): ReactNode {
    const listed = AccountSectionVisibility.listed(this.sections, this.active).filter((section) => this.matches(section));
    if (!listed.length) return <p className={AccountClass.of('nav-empty')}>{this.translate('account.shell.searchEmpty', undefined, 'Nothing matches.')}</p>;
    return AccountSectionRegistry.groups(listed).map((group) => (
      <div key={group.key || 'ungrouped'} className={AccountClass.of('navgroup')}>
        {group.key ? <span className={AccountClass.of('navgroup-label')}>{this.translate(group.labelKey, undefined, group.labelKey)}</span> : null}
        {group.sections.map((section) => this.renderEntry(section))}
      </div>
    ));
  }

  render(): ReactNode {
    return <div className={AccountClass.of('navlist')}>{this.renderGroups()}</div>;
  }
}
