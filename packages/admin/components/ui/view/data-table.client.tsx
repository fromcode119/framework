import { MouseEvent, ReactNode } from 'react';
import { PureReactor, prop, state, bound } from '@fromcode119/react-class-components';
import { DataTablePagination } from '@/components/ui/view/data-table-pagination.client';
import { DataTableHead } from '@/components/ui/view/data-table-head.client';
import { DataTableBody } from '@/components/ui/view/data-table-body.client';
import { DataTableCards } from '@/components/ui/view/data-table-cards.client';
import { StickyColumnLayout } from '@/components/ui/sticky-column-layout';
import { Column } from '@/components/ui/column';
import { DataTableSection } from '@/components/ui/data-table-section';

/** Generic paginated, sortable, selectable data table. Pure presentational class. */
export class DataTable<T extends { id: any }> extends PureReactor {
  /** JSX props — the declared @prop fields, so call sites are type-checked without a <Props> generic. */
  declare props: Pick<DataTable<T>, 'columns' | 'data' | 'loading' | 'totalDocs' | 'limit' | 'page' | 'onPageChange' | 'onSort' | 'currentSort' | 'onRowClick' | 'actions' | 'emptyMessage' | 'selectable' | 'selectedIds' | 'onSelectionChange' | 'groupBy' | 'stickyColumnIds' | 'stickyActions' | 'cards' | 'rowClassName' | 'sections' | 'sectionClassName' | 'onSectionToggle' | 'detail' | 'totals' | 'dense' | 'embedded' | 'tools'>;

  @prop declare columns: Column<T>[];
  @prop declare data: T[];
  @prop declare loading?: boolean;
  @prop declare totalDocs?: number;
  @prop declare limit?: number;
  @prop declare page?: number;
  @prop declare onPageChange?: (page: number) => void;
  @prop declare onSort?: (sort: string) => void;
  @prop declare currentSort?: string;
  @prop declare onRowClick?: (row: T) => void;
  @prop declare actions?: (row: T) => ReactNode;
  @prop declare emptyMessage?: string;
  @prop declare selectable?: boolean;
  @prop declare selectedIds?: string[];
  @prop declare onSelectionChange?: (ids: string[]) => void;
  @prop declare groupBy?: (row: T) => string;
  /** Columns pinned to the left edge, in the order they were pinned. */
  @prop declare stickyColumnIds?: string[];
  /**
   * The row's actions stay reachable while the table scrolls sideways — the default, because a wide
   * table otherwise pushes Edit and Delete off-screen and the row cannot be acted on at all.
   */
  @prop declare stickyActions?: boolean;
  /**
   * Below 960px of the table's OWN width each row becomes a card (see DataTableCards) — the default, the
   * same switch the collection lists make. `false` keeps the table at every width, for a caller that draws
   * its own narrow layout.
   */
  @prop declare cards?: boolean;
  /** Extra classes per row (see DataTableRow.className). */
  @prop declare rowClassName?: (row: T) => string;
  /**
   * The rows split into headed sections, in place of `data` + `groupBy`. A section with no rows still
   * shows its heading (count 0). Each heading carries `data-row-id={section.id}`.
   */
  @prop declare sections?: readonly DataTableSection<T>[];
  /** A section heading is pressed to fold or open it; the caller keeps `collapsed` on the section. */
  @prop declare onSectionToggle?: (section: DataTableSection<T>) => void;
  /** What opens under a row, across the whole table; null while the row is closed. */
  @prop declare detail?: (row: T) => ReactNode;
  /** The last line of the table, by column id: the sums or averages of what is above. */
  @prop declare totals?: Readonly<Record<string, ReactNode>>;
  /** Close rows and narrow cells, for many short figures side by side. */
  @prop declare dense?: boolean;
  /**
   * The table is one part of a record, not a page's list: it reaches the edges of the record's card (in
   * the drawer that edits the record it has a frame), and with the few columns such a table has it stays
   * a table down to 448px of its own width.
   */
  @prop declare embedded?: boolean;
  /** What works on the table, usually its `SearchField`: a line above the head, at its end. */
  @prop declare tools?: ReactNode;
  /** Extra classes per section heading. */
  @prop declare sectionClassName?: (section: DataTableSection<T>) => string;

  /** Measured left offsets for the pinned run, checkbox column included. */
  @state stickyOffsets: number[] = [];
  /**
   * The scroll box's visible width. An expanded row spans the whole table, which can be wider than the
   * screen; its content is pinned to this width so a form opened under a row is never half off-screen.
   */
  @state viewportWidth = 0;

  private headRow = this.ref<HTMLTableRowElement>();
  private scroller = this.ref<HTMLDivElement>();

  private get pinnedIds(): string[] {
    return this.stickyColumnIds ?? [];
  }

  private get orderedColumns(): Column<T>[] {
    return StickyColumnLayout.order(this.columns, this.pinnedIds);
  }

  private get pinnedCount(): number {
    return StickyColumnLayout.pinnedCount(this.columns, this.pinnedIds);
  }

  private get isActionsPinned(): boolean {
    return Boolean(this.actions) && this.stickyActions !== false;
  }

  componentDidMount(): void {
    this.measureStickyOffsets();
    // A column's width is whatever its content needs, so it changes with the viewport.
    this.listen(window, 'resize', this.measureStickyOffsets);
  }

  componentDidUpdate(): void {
    this.measureStickyOffsets();
  }

  /**
   * Reads the real header cell widths, because the table lays out `auto` — no static value can know
   * how wide a column of order numbers or customer names ends up.
   */
  @bound private measureStickyOffsets(): void {
    const viewportWidth = this.scroller.current?.clientWidth ?? 0;
    if (viewportWidth !== this.viewportWidth) this.viewportWidth = viewportWidth;
    const row = this.headRow.current;
    if (!row) return;

    const pinnedCells = this.pinnedCount + (this.selectable ? 1 : 0);
    const widths = Array.from(row.children)
      .slice(0, this.pinnedCount > 0 ? pinnedCells : 0)
      .map((cell) => (cell as HTMLElement).getBoundingClientRect().width);

    const next = StickyColumnLayout.leftOffsets(widths);
    // Guarded because this runs from componentDidUpdate — assigning an equal-but-new array every pass
    // would re-render forever.
    const current = this.stickyOffsets;
    if (next.length === current.length && next.every((value, index) => value === current[index])) return;
    this.stickyOffsets = next;
  }

  @bound private toggleAll(): void {
    const onSelectionChange = this.onSelectionChange;
    if (!onSelectionChange) return;
    const selectedIds = this.selectedIds ?? [];
    if (selectedIds.length === this.data.length) onSelectionChange([]);
    else onSelectionChange(this.data.map((row) => String(row.id)));
  }

  @bound private toggleOne(id: string, event: MouseEvent): void {
    event.stopPropagation();
    const onSelectionChange = this.onSelectionChange;
    if (!onSelectionChange) return;
    const selectedIds = this.selectedIds ?? [];
    const stringId = String(id);
    if (selectedIds.includes(stringId)) onSelectionChange(selectedIds.filter((existing) => existing !== stringId));
    else onSelectionChange([...selectedIds, stringId]);
  }

  @bound private handleSort(columnId: string): void {
    const onSort = this.onSort;
    if (!onSort) return;
    onSort(this.currentSort === `-${columnId}` ? columnId : `-${columnId}`);
  }

  render(): ReactNode {
    const data = this.sections ? this.sections.flatMap((section) => section.rows) : this.data;
    const columns = this.orderedColumns;
    const selectable = this.selectable;
    const selectedIds = this.selectedIds ?? [];

    return (
      <div className={`flex flex-col w-full h-full transition-all duration-300 ${this.cards !== false ? 'fc-data-table' : ''} ${this.embedded ? 'fc-data-table--embedded' : ''} ${this.loading ? 'opacity-60 pointer-events-none' : ''}`}>
        {this.tools ? <div className="fc-dt-tools">{this.tools}</div> : null}
        {this.cards !== false ? (
          <div className="fc-data-table-cards">
            <DataTableCards
              columns={columns}
              data={data}
              loading={this.loading}
              emptyMessage={this.emptyMessage}
              selectable={selectable}
              selectedIds={selectedIds}
              onToggleOne={this.toggleOne}
              onRowClick={this.onRowClick}
              actions={this.actions}
              groupBy={this.groupBy}
              sections={this.sections}
              onSectionToggle={this.onSectionToggle}
              detail={this.detail}
              totals={this.totals}
              rowClassName={this.rowClassName}
            />
          </div>
        ) : null}
        <div className="overflow-x-auto fc-data-table-rows" ref={this.scroller}>
          <table className={`fc-dt ${this.dense ? 'fc-dt--dense' : ''}`}>
            <DataTableHead
              columns={columns}
              rowRef={this.headRow}
              selectable={selectable}
              allSelected={selectedIds.length > 0 && selectedIds.length === data.length}
              someSelected={selectedIds.length > 0}
              onToggleAll={this.toggleAll}
              onSort={this.handleSort}
              currentSort={this.currentSort}
              hasActions={Boolean(this.actions)}
              stickyCount={this.pinnedCount}
              stickyOffsets={this.stickyOffsets}
              stickyActions={this.isActionsPinned}
            />
            <DataTableBody
              columns={columns}
              data={data}
              sections={this.sections}
              sectionClassName={this.sectionClassName}
              onSectionToggle={this.onSectionToggle}
              groupBy={this.groupBy}
              detail={this.detail}
              totals={this.totals}
              loading={this.loading}
              emptyMessage={this.emptyMessage}
              selectable={selectable}
              selectedIds={selectedIds}
              onToggleOne={this.toggleOne}
              onRowClick={this.onRowClick}
              actions={this.actions}
              rowClassName={this.rowClassName}
              stickyCount={this.pinnedCount}
              stickyOffsets={this.stickyOffsets}
              stickyActions={this.isActionsPinned}
              viewportWidth={this.viewportWidth}
            />
          </table>
        </div>

        <DataTablePagination
          totalDocs={this.totalDocs ?? 0}
          limit={this.limit ?? 10}
          page={this.page ?? 1}
          onPageChange={this.onPageChange}
        />
      </div>
    );
  }
}
