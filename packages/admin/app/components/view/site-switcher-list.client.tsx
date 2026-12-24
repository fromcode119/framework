import { ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import { PureReactor, bound, prop, ref, state } from '@fromcode119/react-class-components';
import { Ref } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Input } from '@/components/ui/view/input.client';
import { SiteSwitcherRow } from '@/app/components/view/site-switcher-row';
import { SiteSwitcherRows } from '@/app/components/view/site-switcher-rows';
import { TenantOption } from '@/lib/tenants/tenant-option';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * What the site switcher opens: the sites, and adding one. With more sites than can be read at a glance
 * it starts with a search and the ones opened last.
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
  @ref declare private field: Ref<Input>;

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

  private renderSites(sites: TenantOption[], group: string): ReactNode {
    return sites.flatMap((site) => SiteSwitcherRows.of(site, this.current, this.mode)).map((row) => (
      <button key={`${group}:${row.site.id}:${row.mode}`} type="button" className="fc-menu-action" aria-current={row.selected ? 'true' : undefined} title={row.site.platformAccess ? AdminI18n.t('shell.site.viaRole') : undefined} onClick={() => this.onSelect(row)}>
        <span className="fc-menu-action__text">
          <span className="fc-menu-action__label">{row.label}</span>
          {row.detail ? <span className="fc-menu-action__detail">{row.detail}</span> : null}
        </span>
        <span className="fc-dropdown-choice" data-selected={row.selected ? 'true' : 'false'}>{row.selected ? <FrameworkIcons.Check size={15} /> : null}</span>
      </button>
    ));
  }

  private renderAll(): ReactNode {
    const matching = SiteSwitcherRows.matching(this.sites, this.query);
    if (!matching.length) return <p className="fc-nav-empty">{AdminI18n.t('shell.site.noMatches')}</p>;
    if (!this.searchable || this.query.trim()) return this.renderSites(matching, 'all');
    return (
      <>
        {this.recent.length ? <p className="fc-site-list__title">{AdminI18n.t('shell.site.recent')}</p> : null}
        {this.renderSites(this.recent, 'recent')}
        <p className="fc-site-list__title">{AdminI18n.t('shell.site.all', { count: this.sites.length })}</p>
        {this.renderSites(matching, 'all')}
      </>
    );
  }

  render(): ReactNode {
    const label = AdminI18n.t('shell.site.search');
    return (
      <div className="fc-site-list">
        {this.searchable ? (
          <div className="fc-nav-search fc-site-list__search">
            <FrameworkIcons.Search size={15} className="fc-nav-search__icon" />
            <Input ref={this.field} type="search" value={this.query} onChange={this.search} onKeyDown={this.openFirst} placeholder={label} aria-label={label} inputClassName="fc-nav-search__field" />
          </div>
        ) : null}
        <div className="fc-site-list__rows">{this.renderAll()}</div>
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
