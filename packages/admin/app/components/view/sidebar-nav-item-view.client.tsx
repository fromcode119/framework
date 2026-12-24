import { Kbd } from '@/components/ui/view/kbd.client';
import { ReactElement, ReactNode, RefObject } from 'react';
import { AdminLink } from '@/components/view/admin-link.client';
import { PureReactor, prop, ref, state, Platform } from '@fromcode119/react-class-components';
import { FrameworkIcons, Slot } from '@fromcode119/react';
import { NavSectionPages } from '@/lib/nav-section-pages';
import { NavGroupPanel } from '@/app/components/view/nav-group-panel.client';
import { NavUtils } from '@/lib/nav-utils';
import { ConsoleMountContext } from '@/components/view/console-mount-context.client';
import { AdminNavText } from '@/lib/i18n/admin-nav-text';

/**
 * One section of the console's menu, and — only while you are inside it — the pages under it.
 *
 * The menu follows the page: a section's pages show, indented under it, while the current page is one of
 * them. A row with an arrow is also opened and shut by hand, without leaving the page — Settings and
 * Platform live in separate documents, so a click meant to look inside the list used to load the whole
 * console again, and an open list could not be shut. A choice by hand lasts until the page changes. The
 * look is `admin.css` (`fc-nav-*`), never spelled out here.
 */
export class NavItemView extends PureReactor {
  static contextType = ConsoleMountContext.context;
  declare context: string;

  @prop declare icon?: ReactNode;
  @prop declare label: string;
  @prop declare href: string;
  @prop declare active?: boolean;
  @prop declare onClick?: () => void;
  /** The section's own pages (a plugin's menu entries). */
  @prop declare children?: any[];
  /** More pages of this section (its panel entries), drawn after its own while it is open. */
  @prop declare subItems?: any[];
  @prop declare isMini?: boolean;
  /** The plugin that registered this item; only it may fill the item's trailing slot. */
  @prop declare pluginSlug?: string;
  /** The letter this section answers to after G. Printed on the row, so the key is never a secret. */
  @prop declare shortcut?: string;
  /** The console mount this row's pages live in, when it may be another than the open page's. */
  @prop declare mount?: string;
  /** A row whose pages are one plain list under it, with a chevron saying it opens (Settings, Platform). */
  @prop declare expands?: boolean;
  /** Something behind this row waits for the reader: a dot on it while it is shut, and these words for it. */
  @prop declare notice?: string;
  /** The page the current one belongs to, when a page is reached from a section's page (a record of a list). */
  @prop declare activePathOverride?: string;
  /** Raw pathname from `usePathname()`, supplied by the thin functional shim. */
  @prop declare rawPathname: string | null;

  /** What was opened or shut by hand, by row ('' is this row, else a sub-menu's name), and on which page. */
  @state private byHand: { page: string; open: Record<string, boolean> } = { page: '', open: {} };

  @ref declare private sectionRef: RefObject<HTMLDivElement | null>;

  // An open section's pages can fall below the menu's fold (Settings sits at its foot); bring the whole
  // section into view, moving the menu only as far as needed.
  /** The sub-menu shown OVER the content while the pointer rests on it (desktop). */
  @state private previewGroup = '';
  private previewTimer = 0;
  private static readonly PREVIEW_EVENT = 'fc-nav-group-preview';

  componentDidMount(): void {
    this.revealWhenOpen();
    // One preview on screen: a group opening its pages closes any other section's.
    this.listen(window, NavItemView.PREVIEW_EVENT, (event: Event) => {
      if ((event as CustomEvent).detail !== this) this.closePreviewNow();
    });
  }

  componentWillUnmount(): void {
    window.clearTimeout(this.previewTimer);
  }

  private openPreview(name: string): void {
    window.clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent(NavItemView.PREVIEW_EVENT, { detail: this }));
      this.previewGroup = name;
    }, 80);
  }

  /** Left with a short grace, so the pointer can cross from the group line into its column. */
  private closePreview = (): void => {
    window.clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => this.closePreviewNow(), 220);
  };

  private keepPreview = (): void => {
    window.clearTimeout(this.previewTimer);
  };

  private closePreviewNow(): void {
    window.clearTimeout(this.previewTimer);
    if (this.previewGroup) this.previewGroup = '';
  }

  componentDidUpdate(): void {
    this.revealWhenOpen();
  }

  /** The page the section was last revealed for, so a re-render never drags back a menu scrolled by hand. */
  private revealedFor = '';

  private isOpen(row: string, byPage: boolean): boolean {
    return this.byHand.page === (this.rawPathname || '') ? this.byHand.open[row] ?? byPage : byPage;
  }

  private toggle(row: string, open: boolean): void {
    const page = this.rawPathname || '';
    this.byHand = { page, open: { ...(this.byHand.page === page ? this.byHand.open : {}), [row]: open } };
  }

  private revealWhenOpen(): void {
    const section = this.sectionRef.current;
    // A list opened by hand holds no open page; it is revealed for itself.
    const page = this.openPath || 'by-hand';
    // A long list brings only the open page's own row into view: the whole of it would push the
    // sections above it out of the menu.
    const node = this.expands ? section?.querySelector('.fc-nav-sub__item--active') ?? section : section;
    if (!Platform.isBrowser || !node || this.isMini || !section?.querySelector('.fc-nav-sub')) {
      this.revealedFor = '';
      return;
    }
    if (this.revealedFor === page) return;
    this.revealedFor = page;
    node.scrollIntoView({ block: 'nearest' });
  }

  /** The open page's route, or '' when it lives in another part of the console than this row. */
  private get openPath(): string {
    return this.mount !== undefined && this.mount !== this.context ? '' : this.rawPathname || '';
  }

  private get pages(): any[] {
    return NavSectionPages.unique([...(this.children || []), ...(this.subItems || [])]);
  }

  /**
   * Which page of this section is open. The page the URL itself names wins; the override only decides
   * the cases the URL cannot — a page reached from another section, where the panel says which section
   * it belongs to. It used to be the other way round, and because a section's own landing page is one of
   * its pages, the override `/finance` matched first: standing on /finance/currencies the menu marked
   * "Overview" and left the sub-menu holding Currencies shut, so that sub-menu looked like it did nothing.
   */
  private activePagePath(pages: any[]): string {
    const paths = pages.map((page) => NavUtils.normalizePath(page.path)).filter(Boolean) as string[];
    const matched = NavUtils.resolveBestMatchPath(this.openPath, paths) || '';
    if (matched && matched !== NavUtils.normalizePath(this.href)) return matched;
    const override = NavUtils.normalizePath(this.activePathOverride);
    if (override && paths.includes(override)) return override;
    return matched;
  }

  render(): ReactElement {
    const { icon, label, onClick, isMini } = this;
    const pages = this.pages;
    const href = NavSectionPages.openingHref(this.href, pages);
    const activePage = this.activePagePath(pages);
    const current = Boolean(this.active || activePage);
    const toggles = Boolean(this.expands && !isMini);
    const open = toggles ? this.isOpen('', current) : current;
    const nav = 'fc-nav-item';
    // Of a plain list the open page is the marked row; the row above it only says the list is open.
    const state = current && !(toggles && open && activePage) ? ` ${nav}--active` : '';
    const row = (
      <>
        <span className={`${nav}__icon`}>{icon}</span>
        {!isMini ? <span className={`${nav}__label`}>{label}</span> : null}
        {!isMini && this.shortcut ? <Kbd className={`${nav}__kbd`}>G {this.shortcut.toUpperCase()}</Kbd> : null}
        {this.renderTrailing(href, current, !!isMini)}
        {this.renderEnd(open, !!isMini)}
      </>
    );

    return (
      <div className="fc-nav-section" ref={this.sectionRef}>
        {toggles ? (
          <button type="button" className={`${nav}${state}`} aria-expanded={open} onClick={() => this.toggle('', !open)}>{row}</button>
        ) : (
          <AdminLink
            href={href}
            mount={this.mount}
            onClick={onClick}
            // Collapsed, the icon is the ONLY thing on screen, so the name lives in the tooltip and in the
            // accessible name instead.
            title={isMini ? label : undefined}
            aria-label={isMini ? label : undefined}
            aria-current={current && !activePage ? 'page' : undefined}
            className={`${nav}${isMini ? ` ${nav}--mini` : ''}${state}`}
          >
            {row}
          </AdminLink>
        )}

        {open && !isMini && pages.length > 0 ? (
          <div className="fc-nav-sub">
            {this.expands ? pages.map((page) => this.renderPage(page, activePage)) : NavSectionPages.arrange(pages, label).map((entry) => (entry.kind === 'page'
              ? this.renderPage(entry.page, activePage)
              : this.renderGroup(entry, activePage)))}
          </div>
        ) : null}
      </div>
    );
  }

  /** The row's end: the dot of something waiting, and the chevron of a row that opens a list. */
  private renderEnd(open: boolean, isMini: boolean): ReactNode {
    const dot = this.notice && !open ? <span className="fc-nav-item__dot" role="img" aria-label={this.notice} title={this.notice} /> : null;
    if (isMini || !this.expands) return dot;
    return (
      <span className="fc-nav-item__end">
        {dot}
        <span className={`fc-nav-item__chevron${open ? ' fc-nav-item__chevron--open' : ''}`} aria-hidden="true"><FrameworkIcons.ChevronRight size={14} /></span>
      </span>
    );
  }

  private renderPage(page: any, activePage: string, nested = false): ReactNode {
    const path = NavUtils.normalizePath(page.path);
    const current = path === activePage;
    return (
      <AdminLink
        key={path}
        href={page.path}
        mount={this.mount}
        onClick={this.onClick}
        aria-current={current ? 'page' : undefined}
        className={`fc-nav-sub__item${nested ? ' fc-nav-sub__item--nested' : ''}${current ? ' fc-nav-sub__item--active' : ''}`}
      >
        <span className="fc-nav-sub__label">{AdminNavText.label(page)}</span>
        {this.renderTrailing(page.path, current, false)}
      </AdminLink>
    );
  }

  /**
   * A sub-menu: one line whose name leads to its first page and whose arrow opens and shuts it. On a
   * desktop its pages stand in a second column beside the menu — kept while one of them is open, shown over the content while the pointer is
   * on the line. In the phone's menu the same pages sit under the line while one of them is open.
   */
  private renderGroup(entry: { name: string; pages: any[]; href?: string }, activePage: string): ReactNode {
    const holds = NavSectionPages.holds(entry, activePage);
    const open = this.isOpen(entry.name, holds);
    const previewing = !open && this.previewGroup === entry.name;
    const pages = (nested: boolean) => entry.pages.map((page) => this.renderPage(page, activePage, nested));
    return (
      <div key={`group:${entry.name}`} className={`fc-nav-sub__group${open ? ' fc-nav-sub__group--open' : ''}${previewing ? ' fc-nav-sub__group--preview' : ''}`}>
        <div className="fc-nav-sub__line">
          <AdminLink
            href={entry.href || entry.pages[0].path}
            mount={this.mount}
            onClick={() => { this.closePreviewNow(); this.onClick?.(); }}
            onMouseEnter={() => this.openPreview(entry.name)}
            onMouseLeave={this.closePreview}
            className={`fc-nav-sub__item fc-nav-sub__item--group${holds ? ' fc-nav-sub__item--current' : ''}`}
          >
            <span className="fc-nav-sub__label">{entry.name}</span>
          </AdminLink>
          <button type="button" className="fc-nav-sub__chevron" aria-expanded={open || previewing} aria-label={entry.name} onClick={() => this.toggle(entry.name, !open)}>
            <FrameworkIcons.ChevronRight size={14} />
          </button>
        </div>
        {open ? <div className="fc-nav-sub__group-pages">{pages(true)}</div> : null}
        {open || previewing ? (
          <NavGroupPanel title={entry.name} preview={previewing} onPointerEnter={this.keepPreview} onPointerLeave={this.closePreview}>
            {pages(false)}
          </NavGroupPanel>
        ) : null}
      </div>
    );
  }

  /**
   * The item's trailing slot, `admin.layout.sidebar.item:<path>` — a count, a status dot — filled only
   * by the plugin that registered the item, so no plugin can label another's menu entry. The component
   * receives `{ path, active, isMini }`; collapsed, it sits on the icon's corner. Renders nothing when
   * the slot is empty, so a component returning null hides it.
   */
  private renderTrailing(path: string, active: boolean, isMini: boolean): ReactNode {
    const owner = this.pluginSlug;
    if (!owner) return null;
    return (
      <span className={isMini ? 'fc-nav-item-trailing fc-nav-item-trailing--mini' : 'fc-nav-item-trailing'}>
        <Slot
          name={NavItemView.trailingSlot(path)}
          props={{ path: NavUtils.normalizePath(path), active, isMini }}
          include={({ pluginSlug }) => pluginSlug === owner}
        />
      </span>
    );
  }

  static trailingSlot(path: string): string {
    return `admin.layout.sidebar.item:${NavUtils.normalizePath(path)}`;
  }
}
