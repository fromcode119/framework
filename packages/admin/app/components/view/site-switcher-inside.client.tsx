import { ReactNode } from 'react';
import { PureReactor, Ref, prop, ref } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { SiteSwitcherOption } from '@/app/components/view/site-switcher-option.client';
import { SiteSwitcherRow } from '@/app/components/view/site-switcher-row';
import { SiteSwitcherRows } from '@/app/components/view/site-switcher-rows';
import { SiteFamily } from '@/lib/tenants/site-family';
import { TenantOption } from '@/lib/tenants/tenant-option';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** One main site opened in the switcher: itself, the paths of its address side by side, then the rest it holds. */
export class SiteSwitcherInside extends PureReactor {
  @prop declare family: SiteFamily;
  @prop declare current: TenantOption | null;
  @prop declare mode: string;
  @prop declare onSelect: (row: SiteSwitcherRow) => void;
  @prop declare onBack: () => void;
  @ref declare private back: Ref<HTMLButtonElement>;

  /** The row pressed to come here is gone, and the keyboard would be left on nothing. */
  componentDidMount(): void {
    this.back.current?.focus();
  }

  private renderRows(sites: TenantOption[]): ReactNode {
    return sites.flatMap((site) => SiteSwitcherRows.of(site, this.current, this.mode)).map((row) => <SiteSwitcherOption key={row.key} row={row} path={this.family.pathOf(row.site)} onSelect={this.onSelect} />);
  }

  render(): ReactNode {
    const { family } = this;
    return (
      <div className="fc-site-list">
        <button ref={this.back} type="button" className="fc-menu-action" onClick={this.onBack}>
          <span className="fc-menu-action__icon"><FrameworkIcons.ChevronLeft size={16} /></span>
          <span className="fc-menu-action__text"><span className="fc-menu-action__label">{AdminI18n.t('nav.panel.sites-list')}</span></span>
        </button>
        <div className="fc-site-list__rows fc-site-list__inside">
          {this.renderRows([family.main])}
          {family.paths.length ? <div className="fc-site-list__paths">{this.renderRows(family.paths)}</div> : null}
          {this.renderRows(family.others)}
        </div>
      </div>
    );
  }
}
