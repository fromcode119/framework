import { ReactElement } from 'react';
import { Ref, bound, prop, ref } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { ApplicationUrlUtils } from '@fromcode119/core/client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Avatar } from '@/components/ui/view/avatar.client';
import { Dropdown } from '@/components/ui/view/dropdown.client';
import { HorizontalAlign } from '@/components/ui/enums/horizontal-align.enum';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { SiteSwitcherList } from '@/app/components/view/site-switcher-list.client';
import { SiteSwitcherRow } from '@/app/components/view/site-switcher-row';
import { SiteSwitcherRows } from '@/app/components/view/site-switcher-rows';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { ConsoleSiteEntry } from '@/lib/tenants/console-site-entry';
import { ConsoleSiteState } from '@/lib/tenants/console-site-state';
import { PlatformAccess } from '@/lib/tenants/platform-access';

/**
 * The site this console is on, at the head of the menu, and the way to another one.
 *
 * It holds sites and nothing else. The platform is not one of them: its pages have their own row in the
 * menu, open over the site and leave it chosen.
 */
export class SiteSwitcher extends AdminComponent {
  /** null until the api says which site this is; the row then stands empty rather than guessing. */
  @prop declare site: ConsoleSiteState | null;
  @prop declare isMini?: boolean;
  @ref declare private list: Ref<SiteSwitcherList>;

  /** The site a deployment without site records serves, from its own configured storefront address. */
  private get storefrontHost(): string {
    const base = ApplicationUrlUtils.inferBrowserBaseUrl('frontend');
    if (!base) return '';
    try {
      return new URL(base).host;
    } catch {
      return '';
    }
  }

  private get canAdd(): boolean {
    const user = this.auth.user;
    return Boolean(user?.roles?.includes('admin')) && PlatformAccess.canManagePlatform(user);
  }

  private get name(): { label: string; detail: string } {
    const { site } = this;
    if (!site) return { label: '', detail: '' };
    if (!site.multiTenant) return { label: this.storefrontHost, detail: '' };
    return { label: site.current?.label ?? '', detail: site.current?.primaryHost ?? '' };
  }

  /** Whether there is anything to choose from here: another site, a workspace's other console, or adding one. */
  private get opens(): boolean {
    const { site } = this;
    if (!site || site.locked) return false;
    return this.canAdd || site.sites.length > 1 || site.sites.some((entry) => entry.isWorkspace);
  }

  @bound private async select(row: SiteSwitcherRow): Promise<void> {
    if (row.selected && !AdminPathUtils.isPlatformPage()) return;
    try {
      await ConsoleSiteEntry.open(row.site.id, row.mode);
    } catch (error: unknown) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('shell.site.switch'), SiteSwitcherRows.reasonFor(error));
    }
  }

  @bound private add(): void {
    if (this.site?.multiTenant) window.location.assign(AdminPathUtils.toPlatformPath(AdminConstants.ROUTES.SITES.ROOT));
    else this.router.push(AdminConstants.ROUTES.SITES.ROOT);
  }

  @bound private startSearch(): void {
    this.list.current?.focusSearch();
  }

  private renderFace(opens: boolean): ReactElement {
    const { label, detail } = this.name;
    if (this.isMini) return <span title={label}><Avatar fallback={label.charAt(0).toUpperCase()} size="base" /></span>;
    return (
      <>
        <span className="fc-account__text">
          <span className="fc-account__name">{label}</span>
          {detail ? <span className="fc-account__role">{detail}</span> : null}
        </span>
        {opens ? <FrameworkIcons.ChevronsUpDown size={15} className="fc-account__caret" /> : null}
      </>
    );
  }

  render(): ReactElement {
    const { site, opens } = this;
    const look = `fc-account fc-site-switch__site${this.isMini ? ' fc-site-switch__site--mini' : ''}`;
    if (!site || !opens) return <div className={`${look} fc-site-switch__site--still`}>{this.renderFace(false)}</div>;
    return (
      <div className="fc-site-switch__menu">
        <Dropdown
          block
          align={HorizontalAlign.LEFT}
          items={[]}
          onShown={this.startSearch}
          trigger={<button type="button" className={look} aria-label={`${AdminI18n.t('shell.site.switch')}: ${this.name.label}`}>{this.renderFace(true)}</button>}
          panel={<SiteSwitcherList ref={this.list} sites={site.sites} recent={site.recent} current={site.current} mode={site.mode} onSelect={this.select} onAdd={this.canAdd ? this.add : undefined} />}
        />
      </div>
    );
  }
}
