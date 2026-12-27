import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

/**
 * A short ranking read at a glance: each line is a name, its figure, and a bar behind them as long as the
 * figure is against the top one. With `onPick` every line is pressed (to narrow a page to it, say).
 */
export class BarList extends PureReactor {
  /** `size` is the bar's length, 0 to 100; `note` a quieter second figure after the value. */
  @prop declare items: Array<{ id: string; label: ReactNode; value: ReactNode; note?: ReactNode; size: number }>;
  @prop declare onPick?: (id: string) => void;
  /** What pressing a line does, as its tooltip. */
  @prop declare pickLabel?: string;
  /** Newer figures are on their way: the ones shown are dimmed. */
  @prop declare loading?: boolean;

  render(): ReactNode {
    const name = AdminClass.of('bar-list');
    return (
      <ul className={name} aria-busy={this.loading || undefined}>
        {this.items.map((item) => {
          const body = (
            <>
              <span className={`${name}__bar`} style={{ width: `${Math.min(100, Math.max(0, item.size))}%` }} aria-hidden="true" />
              <span className={`${name}__label`}>{item.label}</span>
              <span className={`${name}__value`}>{item.value}</span>
              {item.note === undefined ? null : <span className={`${name}__note`}>{item.note}</span>}
            </>
          );
          return (
            <li key={item.id}>
              {this.onPick
                ? <button type="button" className={`${name}__line ${name}__line--way`} title={this.pickLabel} onClick={() => this.onPick?.(item.id)}>{body}</button>
                : <div className={`${name}__line`}>{body}</div>}
            </li>
          );
        })}
      </ul>
    );
  }
}
