import { ChangeEvent, KeyboardEvent, ReactElement, ReactNode } from 'react';
import { PureReactor, bound, prop, ref, state, watch } from '@fromcode119/react-class-components';
import { Ref } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Input } from '@/components/ui/view/input.client';
import { SiteSwitcherFamily } from '@/app/components/view/site-switcher-family.client';
import { SiteSwitcherInside } from '@/app/components/view/site-switcher-inside.client';
import { SiteSwitcherOption } from '@/app/components/view/site-switcher-option.client';
import { SiteSwitcherRow } from '@/app/components/view/site-switcher-row';
import { SiteSwitcherRows } from '@/app/components/view/site-switcher-rows';
import { SiteFamily } from '@/lib/tenants/site-family';
import { TenantOption } from '@/lib/tenants/tenant-option';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * What the site switcher opens: the sites, and adding one. With more sites than can be read at a glance
 * it starts with a search and the ones opened last, and lists main sites only: what stands at a main site's
 * paths and subdomains, and the workspaces it sold, open in the list's place.
 */
export class SiteSwitcherList extends PureReactor {
  @prop declare sites: TenantOption[];
  @prop declare recent: TenantOption[];
  @prop declare current: TenantOption | null;
  /** How the open workspace was opened. */
  @prop declare mode: string;
  @prop declare onSelect: (row: SiteSwitcherRow) => void;
  /** Adding a site is the platform's to do; absent for anyone else. */
  @prop declare onAdd?: () => void;

  @state private query = '';
  /** The main site opened in the list's place, by id; '' for the list. */
  @state private inside = '';
  @ref declare private field: Ref<Input>;
  @ref declare private rows: Ref<HTMLDivElement>;

  /** Typing goes to the search as soon as the list is on screen. */
  focusSearch(): void {
    // Only where typing needs no on-screen keyboard: on a phone it would cover the list just opened.
    if (window.matchMedia?.('(hover: hover)').matches) this.field.current?.focus();
  }

  private get searchable(): boolean {
    return this.sites.length > SiteSwitcherRows.READABLE;
  }

  @bound private search(event: ChangeEvent<HTMLInputElement>): void {
    this.query = event.target.value;
  }

  /** Enter opens the first site found, so a name typed is a site opened without the mouse. */
  @bound private openFirst(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || !this.query.trim()) return;
    event.preventDefault();
    const [site] = SiteSwitcherRows.matching(this.sites, this.query);
    const [row] = site ? SiteSwitcherRows.of(site, this.current, this.mode) : [];
    if (row) this.onSelect(row);
  }

  @bound private openFamily(family: SiteFamily): void {
    this.inside = family.main.id;
  }

  @bound private closeFamily(): void {
    this.inside = '';
  }

  /** Back in the list, at the row that was opened. */
  @watch('inside') onInsideChange(next: string, previous: string): void {
    if (!next) this.rows.current?.querySelector<HTMLElement>(`[data-site-family="${CSS.escape(previous)}"]`)?.focus();
  }

  private renderSites(sites: TenantOption[]): ReactElement[] {
    return sites.flatMap((site) => SiteSwitcherRows.of(site, this.current, this.mode)).map((row) => <SiteSwitcherOption key={row.key} row={row} onSelect={this.onSelect} />);
  }

  private renderFamilies(families: SiteFamily[]): ReactNode {
    return families.flatMap((family) => (family.members.length ? [<SiteSwitcherFamily key={family.main.id} family={family} onOpen={this.openFamily} />] : this.renderSites([family.main])));
  }

  private renderAll(): ReactNode {
    const matching = SiteSwitcherRows.matching(this.sites, this.query);
    if (!matching.length) return <p className="fc-nav-empty">{AdminI18n.t('shell.site.noMatches')}</p>;
    if (!this.searchable || this.query.trim()) return this.renderSites(matching);
    const families = SiteFamily.of(this.sites);
    return (
      <>
        {this.recent.length ? <p className="fc-site-list__title">{AdminI18n.t('shell.site.recent')}</p> : null}
        {this.renderSites(this.recent)}
        <p className="fc-site-list__title">{AdminI18n.t('shell.site.all', { count: families.length })}</p>
        {this.renderFamilies(families)}
      </>
    );
  }

  render(): ReactNode {
    const family = this.inside ? SiteFamily.of(this.sites).find((entry) => entry.main.id === this.inside) : undefined;
    if (family) return <SiteSwitcherInside family={family} current={this.current} mode={this.mode} onSelect={this.onSelect} onBack={this.closeFamily} />;
    const label = AdminI18n.t('shell.site.search');
    return (
      <div className="fc-site-list">
        {this.searchable ? (
          <div className="fc-nav-search fc-site-list__search">
            <FrameworkIcons.Search size={15} className="fc-nav-search__icon" />
            <Input ref={this.field} type="search" value={this.query} onChange={this.search} onKeyDown={this.openFirst} placeholder={label} aria-label={label} inputClassName="fc-nav-search__field" />
          </div>
        ) : null}
        <div ref={this.rows} className="fc-site-list__rows">{this.renderAll()}</div>
        {this.onAdd ? (
          <button type="button" className="fc-menu-action" onClick={this.onAdd}>
            <span className="fc-menu-action__icon"><FrameworkIcons.Plus size={16} /></span>
            <span className="fc-menu-action__text"><span className="fc-menu-action__label">{AdminI18n.t('shell.account.addSite')}</span></span>
          </button>
        ) : null}
      </div>
    );
  }
}
