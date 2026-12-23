import { Avatar } from '@/components/ui/view/avatar.client';
import { ReactElement } from 'react';
import { prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Dropdown } from '@/components/ui/view/dropdown.client';
import { HorizontalAlign } from '@/components/ui/enums/horizontal-align.enum';
import { DropdownPlacement } from '@/components/ui/enums/dropdown-placement.enum';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { AvatarSize } from '@/app/components/enums/avatar-size.enum';
import { RoleWords } from '@/app/users/role-words';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminConsoleLanguage } from '@/lib/i18n/admin-console-language';
import { SidebarLanguageItems } from '@/app/components/view/sidebar-language-items';
import { HostInfoClient } from '@/lib/tenants/host-info-client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AppEnv } from '@/lib/env';
import { ThemeMode } from '@fromcode119/core/client';

/**
 * Who you are signed in as, at the foot of the sidebar, and what is about YOU: the profile, certificates,
 * light or dark, the assistant, the language and signing out. Which site you are on is not about you and
 * stands at the head of the menu ({@link SiteSwitcher}).
 */
export class SidebarAccountCard extends AdminComponent {
  @prop declare isMini?: boolean;

  /** The reader's own console language ('' = the site's default) and what the site offers. */
  @state private personalLanguage = '';
  /** A customers' console: the person's account with the site lives here, in place of the profile. */
  @state private accountHost = false;

  private mounted = false;

  componentDidMount(): void {
    this.mounted = true;
    void this.loadLanguage();
    void HostInfoClient.accountHost().then((accountHost) => { if (this.mounted) this.accountHost = accountHost; });
  }

  private async loadLanguage(): Promise<void> {
    const { personal } = await AdminConsoleLanguage.current();
    if (this.mounted) this.personalLanguage = personal;
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private get initial(): string {
    return this.auth.user?.email?.charAt(0).toUpperCase() || '?';
  }

  private get displayName(): string {
    return this.auth.user?.email?.split('@')[0] || '';
  }

  /** What this person is here, in words: a role the console names, or a site's own role as it was named. */
  private get role(): string {
    const role = String(this.auth.user?.roles?.[0] ?? '');
    return role ? RoleWords.slugTitle(role) : '';
  }

  /** Light/dark and the assistant: about how you work, so they sit with you rather than with a page. */
  private get preferenceItems(): IDropdownItem[] {
    const dark = this.theme === ThemeMode.DARK;
    return [
      {
        label: AdminI18n.t(dark ? 'shell.account.lightMode' : 'shell.account.darkMode'),
        icon: dark ? <FrameworkIcons.Sun size={16} /> : <FrameworkIcons.Moon size={16} />,
        onClick: this.runtime.toggleTheme,
      },
      ...(AppEnv.AI_ENABLED ? [{
        label: AdminI18n.t('shell.assistant'),
        icon: <FrameworkIcons.Zap size={16} />,
        onClick: () => this.router.push(AdminConstants.ROUTES.MINIMAL),
      }] : []),
    ];
  }

  private get items(): IDropdownItem[] {
    const { user, logout } = this.auth;
    return [
      this.accountHost
        ? { label: AdminI18n.t('shell.account.account'), icon: <FrameworkIcons.User size={16} />, onClick: () => this.router.push(AdminConstants.ROUTES.ACCOUNT) }
        : {
            label: AdminI18n.t('shell.account.profile'),
            icon: <FrameworkIcons.User size={16} />,
            onClick: () => user?.id && this.router.push(AdminConstants.ROUTES.USERS.DETAIL(user.id)),
          },
      ...(user?.roles?.includes('admin')
        ? [{
            label: AdminI18n.t('shell.account.certificates'),
            icon: <FrameworkIcons.Lock size={16} />,
            onClick: () => this.router.push(AdminConstants.ROUTES.CERTIFICATES.ROOT),
          }]
        : []),
      ...this.preferenceItems,
      ...SidebarLanguageItems.build({
        personal: this.personalLanguage,
        ...AdminConsoleLanguage.site(this.runtime?.globalSettings),
        onError: (message) => this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('shell.account.language'), message),
      }),
      {
        label: AdminI18n.t('shell.account.signOut'),
        icon: <FrameworkIcons.Logout size={16} />,
        onClick: logout,
      },
    ];
  }

  /** The console's `Avatar`, at the row's size or the menu head's. It was a brand-filled circle of its own. */
  private avatar(size: AvatarSize): ReactElement {
    return <Avatar fallback={this.initial} size={size === AvatarSize.SMALL ? 'base' : 'large'} />;
  }

  /** The same identity the trigger shows, repeated at the top of the menu so the menu stands alone. */
  private get menuHeader(): ReactElement {
    return (
      <div className="fc-account fc-account--head">
        {this.avatar(AvatarSize.MEDIUM)}
        <div className="fc-account__text">
          <span className="fc-account__name">
            {this.displayName}
          </span>
          <span className="fc-account__role">
            {this.auth.user?.email}
          </span>
        </div>
      </div>
    );
  }

  private get trigger(): ReactElement {
    if (this.isMini) {
      return (
        <span className="flex justify-center py-1" title={this.auth.user?.email || AdminI18n.t('shell.account.account')}>
          {this.avatar(AvatarSize.SMALL)}
        </span>
      );
    }

    return (
      <span className="fc-account">
        {this.avatar(AvatarSize.SMALL)}
        <span className="fc-account__text">
          <span className="fc-account__name">
            {this.displayName}
          </span>
          {this.role ? <span className="fc-account__role">{this.role}</span> : null}
        </span>
        {/*
          * The SELECTOR affordance, not an arrow and not a single caret.
          *
          * `Up` was a navigation/upload glyph. A lone `ChevronUp` was better but still asserts a
          * direction, and this row does not go up — it opens a menu. The paired chevrons are what every switcher of this shape uses, and they claim
          * nothing about where you are headed.
          */}
        <FrameworkIcons.ChevronsUpDown size={15} className="fc-account__caret" />
      </span>
    );
  }

  render(): ReactElement {
    return (
      <div className="fc-account-slot">
        <Dropdown
          block
          placement={DropdownPlacement.BESIDE}
          align={HorizontalAlign.LEFT}
          items={this.items}
          trigger={this.trigger}
          header={this.menuHeader}
        />
      </div>
    );
  }
}
