import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ArrowRight, Check } from 'lucide-react';
import { AdminClass } from '@/lib/admin-class';
import { IChangeCardRow } from '@/components/ui/view/interfaces/change-card-row.interface';

/**
 * Changes shown before they are made: every place they touch under its number, and one answer to them all.
 *
 * It decides nothing: which rows are ticked and the buttons in the foot are the caller's.
 */
export class ChangeCard extends PureReactor {
  /** The one difference all the rows share, said big. */
  @prop declare headline?: { before: ReactNode; after: ReactNode };
  /** Said big when there is no such difference. */
  @prop declare title?: ReactNode;
  @prop declare rows: IChangeCardRow[];
  @prop declare onTick?: (id: string) => void;
  /** The accessible name of a row's tick. */
  @prop declare tickLabel?: string;
  /** Shows the row's place on the page beside the card. */
  @prop declare onOpenRow?: (id: string) => void;
  /** Read out before an old and a new value. */
  @prop declare beforeLabel: string;
  @prop declare afterLabel: string;
  /** Across the top of the card: a piece of the page with the change on it. */
  @prop declare top?: ReactNode;
  /** Something to know before answering: a value moved on, or a save was refused. */
  @prop declare note?: ReactNode;
  @prop declare foot?: ReactNode;
  /** It is carried out. */
  @prop declare done?: boolean;

  render(): ReactNode {
    const name = AdminClass.of('change-card');
    return (
      <section className={`${name}${this.done ? ` ${name}--done` : ''}`}>
        {this.top ? <div className={`${name}__top`}>{this.top}</div> : null}
        {this.headline ? (
          <h4 className={`${name}__headline`}><span className="sr-only">{this.beforeLabel}: </span><s>{this.headline.before}</s><ArrowRight size={24} aria-hidden /><span className="sr-only">{this.afterLabel}: </span><span>{this.headline.after}</span></h4>
        ) : this.title ? <h4 className={`${name}__title`}>{this.title}</h4> : null}
        <ul className={`${name}__rows`}>{this.rows.map((row) => this.renderRow(row, name))}</ul>
        {this.note ? <p className={`${name}__note`} role="status">{this.note}</p> : null}
        {this.foot ? <footer className={`${name}__foot`}>{this.foot}</footer> : null}
      </section>
    );
  }

  private renderRow(row: IChangeCardRow, name: string): ReactNode {
    const words = <><b>{row.label}</b>{row.place ? <span className={`${name}__place`}>{row.place}</span> : null}</>;
    return (
      <li key={row.id} className={`${name}__row${row.quiet || row.ticked === false ? ` ${name}__row--quiet` : ''}`}>
        <i className={`${name}__number`}>{row.number}</i>
        <div className={`${name}__what`}>
          {this.onOpenRow ? <button type="button" className={`${name}__open`} onClick={() => this.onOpenRow?.(row.id)}>{words}</button> : <div className={`${name}__open`}>{words}</div>}
          {row.after === undefined ? null : (
            <div className={`${name}__values`}>
              {row.before === undefined ? null : <p className={`${name}__before`}><span className="sr-only">{this.beforeLabel}: </span>{row.before}</p>}
              <p className={`${name}__after`}><span className="sr-only">{this.afterLabel}: </span>{row.after}</p>
            </div>
          )}
        </div>
        {row.ticked === undefined || !this.onTick ? null : (
          <button type="button" role="checkbox" aria-checked={row.ticked} aria-label={`${this.tickLabel}: ${row.number}`} className={`${name}__tick`} onClick={() => this.onTick?.(row.id)}>
            {row.ticked ? <Check size={15} strokeWidth={3} /> : null}
          </button>
        )}
      </li>
    );
  }
}
