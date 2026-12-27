import { MouseEvent, ReactNode } from 'react';
import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { Checkbox } from '@/components/ui/view/checkbox.client';
import { Column } from '@/components/ui/column';

/**
 * One {@link DataTable} row on a narrow screen, laid out like a collection list card: the first column is
 * the title, every other column reads under it with its heading, and the row's actions sit at the bottom.
 */
export class DataTableCard<T extends { id: any }> extends PureReactor {
  declare props: Pick<DataTableCard<T>, 'row' | 'columns' | 'selectable' | 'selected' | 'onToggleOne' | 'onRowClick' | 'actions' | 'className'>;

  @prop declare row: T;
  @prop declare columns: Column<T>[];
  @prop declare selectable?: boolean;
  @prop declare selected?: boolean;
  @prop declare onToggleOne?: (id: string, event: MouseEvent) => void;
  @prop declare onRowClick?: (row: T) => void;
  @prop declare actions?: (row: T) => ReactNode;
  /** The row's own extra classes, the same ones it carries as a table row. */
  @prop declare className?: string;

  @bound private open(): void {
    this.onRowClick?.(this.row);
  }

  @bound private toggle(event: MouseEvent): void {
    event.stopPropagation();
    this.onToggleOne?.(String(this.row.id), event);
  }

  @bound private stop(event: MouseEvent): void {
    event.stopPropagation();
  }

  private value(column: Column<T>): ReactNode {
    const { row } = this;
    return typeof column.accessor === 'function' ? column.accessor(row) : String(row[column.accessor] ?? '');
  }

  /** A column with nothing to say ('' / '-' / '—' / null) is left off the card instead of printing its heading alone. */
  private static isEmpty(value: ReactNode): boolean {
    return value === null || value === undefined || value === false || (typeof value === 'string' && ['', '-', '—'].includes(value.trim()));
  }

  private renderDetails(columns: Column<T>[]): ReactNode {
    const parts = columns
      .map((column) => ({ column, value: this.value(column) }))
      .filter(({ value }) => !DataTableCard.isEmpty(value));
    if (!parts.length) return null;
    return (
      <div className="fc-dt-card__details mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 fc-size-xs font-medium fc-tone-muted">
        {parts.map(({ column, value }) => (
          <span key={column.id} className="fc-dt-card__part inline-flex min-w-0 max-w-full items-center gap-1.5">
            {column.header ? <span className="shrink-0 fc-tone-muted">{column.header}</span> : null}
            <span className="fc-dt-card__value min-w-0">{value}</span>
          </span>
        ))}
      </div>
    );
  }

  render(): ReactNode {
    const [titleColumn, ...rest] = this.columns;
    const actions = this.actions?.(this.row);
    return (
      <div
        className={`flex gap-3 ps-3 pe-4 py-3 border-t fc-tone-line first:border-t-0 ${this.onRowClick ? 'cursor-pointer' : ''} ${this.selected ? 'fc-tone-brand-soft' : ''} ${this.className ?? ''}`}
        onClick={this.open}
      >
        {this.selectable ? (
          <button type="button" onClick={this.toggle} aria-pressed={this.selected} className="shrink-0 self-start p-1 -m-0.5">
            <Checkbox checked={this.selected} presentational />
          </button>
        ) : null}
        <div className="fc-dt-card__body flex-1 min-w-0">
          {titleColumn ? (
            <div className="min-w-0 fc-size-md font-medium leading-snug fc-tone-text">{this.value(titleColumn)}</div>
          ) : null}
          {this.renderDetails(rest)}
          {actions ? <div className="fc-dt-card__actions mt-2 flex flex-wrap items-center justify-end gap-2" onClick={this.stop}>{actions}</div> : null}
        </div>
      </div>
    );
  }
}
