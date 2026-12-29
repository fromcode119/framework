import { Fragment } from 'react';
import { MouseEvent, ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { DataTableCard } from '@/components/ui/view/data-table-card.client';
import { Column } from '@/components/ui/column';
import { DataTableSection } from '@/components/ui/data-table-section';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Loader } from '@/components/ui/view/loader.client';
import { EmptyState } from '@/components/ui/view/empty-state.client';

/**
 * A {@link DataTable} below desktop width. Every plugin screen built on DataTable used to keep its table on
 * a phone — squeezed into one-word columns or scrolled sideways — while the collection lists turned into
 * cards. This gives those screens the same cards, with no change at the call site.
 */
export class DataTableCards<T extends { id: any }> extends PureReactor {
  declare props: Pick<DataTableCards<T>, 'columns' | 'data' | 'loading' | 'emptyMessage' | 'selectable' | 'selectedIds' | 'onToggleOne' | 'onRowClick' | 'actions' | 'groupBy' | 'sections' | 'onSectionToggle' | 'detail' | 'totals' | 'rowClassName'>;

  @prop declare columns: Column<T>[];
  @prop declare data: T[];
  @prop declare loading?: boolean;
  @prop declare emptyMessage?: string;
  @prop declare selectable?: boolean;
  @prop declare selectedIds: string[];
  @prop declare onToggleOne?: (id: string, event: MouseEvent) => void;
  @prop declare onRowClick?: (row: T) => void;
  @prop declare actions?: (row: T) => ReactNode;
  @prop declare groupBy?: (row: T) => string;
  @prop declare sections?: readonly DataTableSection<T>[];
  @prop declare onSectionToggle?: (section: DataTableSection<T>) => void;
  @prop declare detail?: (row: T) => ReactNode;
  @prop declare totals?: Readonly<Record<string, ReactNode>>;
  @prop declare rowClassName?: (row: T) => string;

  private renderEmpty(): ReactNode {
    if (this.loading) return <div className="flex justify-center py-10"><Loader label={AdminI18n.t('common.loading')} /></div>;
    return (
      <EmptyState icon={<FrameworkIcons.Search size={22} />} title={this.emptyMessage ?? AdminI18n.t('ui.table.empty')} />
    );
  }

  private renderCard(row: T): ReactNode {
    const detail = this.detail?.(row);
    return (
      <Fragment key={String(row.id)}>
        <DataTableCard
          row={row}
          columns={this.columns}
          selectable={this.selectable}
          selected={this.selectedIds.includes(String(row.id))}
          onToggleOne={this.onToggleOne}
          onRowClick={this.onRowClick}
          actions={this.actions}
          className={this.rowClassName?.(row)}
        />
        {detail ? <div className="fc-dt-detail__body">{detail}</div> : null}
      </Fragment>
    );
  }

  /** A section's or the totals' own figures, each after its column's name. */
  private renderFigures(cells: Readonly<Record<string, ReactNode>>): ReactNode {
    return this.columns.filter((column) => cells[column.id] !== undefined).map((column, index) => (
      <span key={column.id} className="fc-dt-figure">{index === 0 && column === this.columns[0] ? null : <span>{column.header}</span>}{cells[column.id]}</span>
    ));
  }

  private renderSection(section: DataTableSection<T>): ReactNode {
    const Chevron = section.collapsed ? FrameworkIcons.ChevronRight : FrameworkIcons.ChevronDown;
    const words = <><span className="fc-list-group__label">{section.label}</span><span className="fc-list-group__count">{section.rows.length}</span></>;
    return (
      <Fragment key={section.id}>
        <div className="fc-list-group" data-row-id={section.id}>
          {this.onSectionToggle
            ? <button type="button" className="fc-list-group__toggle" aria-expanded={!section.collapsed} onClick={() => this.onSectionToggle?.(section)}><Chevron size={14} />{words}</button>
            : words}
          {section.cells ? <div className="fc-dt-figures">{this.renderFigures(section.cells)}</div> : null}
        </div>
        {section.collapsed ? null : section.rows.map((row) => this.renderCard(row))}
      </Fragment>
    );
  }

  private renderTotals(): ReactNode {
    return this.totals ? <div className="fc-dt-totals fc-dt-figures">{this.renderFigures(this.totals)}</div> : null;
  }

  render(): ReactNode {
    const data = this.data;
    const sections = this.sections;
    if (sections ? sections.length === 0 : data.length === 0) return this.renderEmpty();
    if (sections) return <div>{sections.map((section) => this.renderSection(section))}{this.renderTotals()}</div>;
    const groupBy = this.groupBy;
    return (
      <div>
        {data.map((row, index) => {
          const groupKey = groupBy ? (groupBy(row) || '—') : null;
          const showGroupHeader = groupKey !== null && (index === 0 || groupKey !== (groupBy!(data[index - 1]) || '—'));
          return (
            <Fragment key={String(row.id ?? index)}>
              {showGroupHeader ? (
                <div className="px-3 py-2 fc-tone-raised border-y fc-tone-line fc-size-xs font-medium fc-tone-muted">{groupKey}</div>
              ) : null}
              {this.renderCard(row)}
            </Fragment>
          );
        })}
        {this.renderTotals()}
      </div>
    );
  }
}
