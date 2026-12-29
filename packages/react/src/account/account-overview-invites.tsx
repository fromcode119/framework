import { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { AccountRouteUtils } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountClass } from '@react/account/account-class';
import { AccountSection } from '@react/account/account-section';
import { AccountSectionIcons } from '@react/account/account-section-icons';
import { AccountSectionVisibility } from '@react/account/account-section-visibility';
import { AccountSummaryStore } from '@react/account/account-summary-store';
import { IAccountSectionNavigate } from '@react/account/interfaces/account-section-navigate.interface';

/**
 * "Add to your profile" on the overview: the sections the menu leaves out because they are empty and that the person
 * can start themselves. Each owner words its own line (`invite` on the section's descriptor); one that got its first
 * entry moves from here to the menu.
 */
export class AccountOverviewInvites extends PluginComponent {
  declare props: Pick<AccountOverviewInvites, 'sections' | 'navigate'>;
  @prop declare sections: AccountSection[];
  @prop declare navigate?: IAccountSectionNavigate;

  componentDidMount(): void {
    this.subscribe((onChange) => AccountSummaryStore.subscribe(onChange));
  }

  private renderInvite(section: AccountSection): ReactNode {
    const href = AccountRouteUtils.sectionPath(section.key);
    return (
      <li key={section.key}>
        <a className={AccountClass.of('invite')} href={href} onClick={(event) => this.navigate?.(event, section.key, href)}>
          <span className={AccountClass.of('invite-icon')} aria-hidden="true">{AccountSectionIcons.for(section.key, section.icon)}</span>
          <span className={AccountClass.of('invite-text')}>
            <span className={AccountClass.of('invite-label')}>{this.t(section.inviteLabelKey, undefined, section.inviteLabelKey)}</span>
            {section.inviteTextKey ? <span className={AccountClass.of('invite-line')}>{this.t(section.inviteTextKey, undefined, '')}</span> : null}
          </span>
        </a>
      </li>
    );
  }

  render(): ReactNode {
    const invited = AccountSectionVisibility.invited(this.sections);
    if (!invited.length) return null;
    return (
      <section className={AccountClass.of('card')}>
        <h2 className={AccountClass.of('invites-title')}>{this.t('account.overview.add', undefined, 'Add to your profile')}</h2>
        <ul className={AccountClass.of('invites')}>{invited.map((section) => this.renderInvite(section))}</ul>
      </section>
    );
  }
}
