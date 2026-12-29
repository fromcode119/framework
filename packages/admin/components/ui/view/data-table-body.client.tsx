import { Fragment } from 'react';
import { MouseEvent, ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { DataTableRow } from '@/components/ui/view/data-table-row.client';
import { DataTableSection } from '@/components/ui/data-table-section';
import { Column } from '@/components/ui/column';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Loader } from '@/components/ui/view/loader.client';
import { EmptyState } from '@/components/ui/view/empty-state.client';

/** The rows of a {@link DataTable}: under headings or plain, what opens under a row, and the totals line. */
export class DataTableBody<T extends { id: any }> extends PureReactor {
  declare props: Pick<DataTableBody<T>, 'columns' | 'data' | 'sections' | 'sectionClassName' | 'onSectionToggle' | 'groupBy' | 'detail' | 'totals' | 'loading' | 'emptyMessage' | 'selectable' | 'selectedIds' | 'onToggleOne' | 'onRowClick' | 'actions' | 'rowClassName' | 'stickyCount' | 'stickyOffsets' | 'stickyActions' | 'viewportWidth'>;

  @prop declare columns: Column<T>[];
  @prop declare data: T[];
  @prop declare sections?: readonly DataTableSection<T>[];
  @prop declare sectionClassName?: (section: DataTableSection<T>) => string;
  @prop declare onSectionToggle?: (section: DataTableSection<T>) => void;
  @prop declare groupBy?: (row: T) => string;
  @prop declare detail?: (row: T) => ReactNode;
  @prop declare totals?: Readonly<Record<string, ReactNode>>;
  @prop declare loading?: boolean;
  @prop declare emptyMessage?: string;
  @prop declare selectable?: boolean;
  @prop declare selectedIds: string[];
  @prop declare onToggleOne: (id: string, event: MouseEvent) => void;
  @prop declare onRowClick?: (row: T) => void;
  @prop declare actions?: (row: T) => ReactNode;
  @prop declare rowClassName?: (row: T) => string;
  @prop declare stickyCount: number;
  @prop declare stickyOffsets: number[];
  @prop declare stickyActions?: boolean;
  /** The scroll box's visible width: what opens under a row is held to it, so it never runs off-screen. */
  @prop declare viewportWidth: number;

  private get span(): number {
    return this.columns.length + (this.actions ? 1 : 0) + (this.selectable ? 1 : 0);
  }

  /** No rows: still being read, or none. A blank body while reading looked like a page that had broken. */
  private renderEmpty(): ReactNode {
    return (
      <tr>
        <td colSpan={this.span}>
          {this.loading
            ? <div className="flex justify-center py-10"><Loader label={AdminI18n.t('common.loading')} /></div>
            : <EmptyState icon={<FrameworkIcons.Search size={22} />} title={this.emptyMessage ?? AdminI18n.t('ui.table.empty')} />}
        </td>
      </tr>
    );
  }

  private renderHeading(key: string, label: string, count: number, section?: DataTableSection<T>): ReactNode {
    const toggle = section && this.onSectionToggle ? () => this.onSectionToggle?.(section) : undefined;
    const Chevron = section?.collapsed ? FrameworkIcons.ChevronRight : FrameworkIcons.ChevronDown;
    const words = (
      <>
        <span className="fc-list-group__label">{label}</span>
        <span className="fc-list-group__count">{count}</span>
      </>
    );
    const title = toggle
      ? <button type="button" className="fc-list-group__toggle" aria-expanded={!section?.collapsed} onClick={toggle}><Chevron size={14} />{words}</button>
      : words;
    const className = `fc-list-group ${section ? this.sectionClassName?.(section) ?? '' : ''}`;
    if (!section?.cells) {
      return <tr key={`heading:${key}`} data-row-id={section?.id} className={className}><td colSpan={this.span} className="fc-list-group__cell">{title}</td></tr>;
    }
    return <tr key={`heading:${key}`} data-row-id={section.id} className={className}>{this.renderFigures(section.cells, title)}</tr>;
  }

  /** One cell per column, the first one named by `title`: a section's own figures, or the totals. */
  private renderFigures(cells: Readonly<Record<string, ReactNode>>, title?: ReactNode): ReactNode {
    return (
      <>
        {this.selectable ? <td className="fc-dt-td fc-dt-td--check" /> : null}
        {this.columns.map((column, index) => (
          <td key={column.id} className={`fc-dt-td ${column.className ?? ''}`}>
            <div className="fc-dt-cell">{index === 0 && title !== undefined ? title : cells[column.id]}</div>
          </td>
        ))}
        {this.actions ? <td className="fc-dt-td fc-dt-td--actions" /> : null}
      </>
    );
  }

  private renderRow(row: T, index: number): ReactNode {
    const detail = this.detail?.(row);
    return (
      <Fragment key={String(row.id || (row as any).key || (row as any).slug || index)}>
        <DataTableRow
          row={row}
          columns={this.columns}
          selectable={this.selectable}
          selected={this.selectedIds.includes(String(row.id))}
          onToggleOne={this.onToggleOne}
          onRowClick={this.onRowClick}
          actions={this.actions}
          stickyCount={this.stickyCount}
          stickyOffsets={this.stickyOffsets}
          stickyActions={this.stickyActions}
          className={this.rowClassName?.(row)}
        />
        {detail ? (
          <tr className="fc-dt-detail">
            <td colSpan={this.span}><div className="fc-dt-detail__body" style={{ width: this.viewportWidth || undefined }}>{detail}</div></td>
          </tr>
        ) : null}
      </Fragment>
    );
  }

  private renderSections(sections: readonly DataTableSection<T>[]): ReactNode {
    return sections.map((section) => (
      <Fragment key={`section:${section.id}`}>
        {this.renderHeading(section.id, section.label, section.rows.length, section)}
        {section.collapsed ? null : section.rows.map((row, index) => this.renderRow(row, index))}
      </Fragment>
    ));
  }

  private renderRows(): ReactNode {
    const { data, groupBy, sections } = this;
    if (sections ? sections.length === 0 : data.length === 0) return this.renderEmpty();
    if (sections) return this.renderSections(sections);
    const counts: Record<string, number> = {};
    if (groupBy) for (const row of data) { const key = groupBy(row) || '—'; counts[key] = (counts[key] || 0) + 1; }
    return data.map((row, index) => {
      const key = groupBy ? (groupBy(row) || '—') : null;
      const starts = key !== null && (index === 0 || key !== (groupBy!(data[index - 1]) || '—'));
      return (
        <Fragment key={`row:${String(row.id || index)}`}>
          {starts ? this.renderHeading(key!, key!, counts[key!]) : null}
          {this.renderRow(row, index)}
        </Fragment>
      );
    });
  }

  render(): ReactNode {
    return (
      <>
        <tbody>{this.renderRows()}</tbody>
        {this.totals ? <tfoot><tr className="fc-dt-totals">{this.renderFigures(this.totals)}</tr></tfoot> : null}
      </>
    );
  }
}
