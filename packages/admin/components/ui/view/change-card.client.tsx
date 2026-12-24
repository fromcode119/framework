import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';
import { IChangeCardRow } from '@/components/ui/view/interfaces/change-card-row.interface';

/**
 * A change shown before it is made: each value as it is now and as it would become, and the answer to it.
 *
 * It decides nothing: the badge beside the title and the buttons in the foot are the caller's.
 */
export class ChangeCard extends PureReactor {
  @prop declare title: ReactNode;
  /** A badge saying where the change stands. */
  @prop declare badge?: ReactNode;
  @prop declare rows: IChangeCardRow[];
  @prop declare beforeLabel: string;
  @prop declare afterLabel: string;
  /** Something to know before answering: the value moved on, or the save was refused. */
  @prop declare note?: ReactNode;
  @prop declare foot?: ReactNode;
  /** It was refused or taken back: still readable, no longer asking for attention. */
  @prop declare quiet?: boolean;

  render(): ReactNode {
    const name = AdminClass.of('change-card');
    return (
      <section className={`${name}${this.quiet ? ` ${name}--quiet` : ''}`}>
        <header className={`${name}__head`}><h4 className={`${name}__title`}>{this.title}</h4>{this.badge}</header>
        <dl className={`${name}__rows`}>
          {this.rows.map((row, index) => (
            <div key={index} className={`${name}__row`}>
              <dt className={`${name}__label`}>{row.label}</dt>
              {row.before === undefined ? null : <dd className={`${name}__before`}><span className={`${name}__when`}>{this.beforeLabel}</span>{row.before}</dd>}
              <dd className={`${name}__after`}><span className={`${name}__when`}>{this.afterLabel}</span>{row.after}</dd>
            </div>
          ))}
        </dl>
        {this.note ? <p className={`${name}__note`}>{this.note}</p> : null}
        {this.foot ? <footer className={`${name}__foot`}>{this.foot}</footer> : null}
      </section>
    );
  }
}
