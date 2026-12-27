import { AdminLink } from '@/components/view/admin-link.client';
import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

export class StatCard extends PureReactor {
  @prop declare title: string;
  @prop declare value: string;
  @prop declare icon?: ReactNode;
  /** One line under the figure: what it counts, over what time. */
  @prop declare note?: ReactNode;
  /** The colour of the icon when the figure is good or bad news; quiet when left out. */
  @prop declare tone?: 'success' | 'warning' | 'danger' | 'info';
  @prop declare trend?: {
    value: number;
    /** The figure went up. */
    isPositive: boolean;
    /** Whether that is good news, when up is not (a bounce rate). Left out, up is good. */
    isGood?: boolean;
    /** The change as it is printed, when it is not a plain `12%`. */
    label?: string;
  };
  /** Where the figure leads: the whole tile is then the way there. */
  @prop declare href?: string;
  /** What pressing the tile does, when it leads nowhere by address. */
  @prop declare onClick?: () => void;

  /** This tile is the one chosen among its neighbours (its figure is on the chart below). Needs `onClick`. */
  @prop declare selected?: boolean;

  render(): ReactNode {
    const { title, value, icon, trend, note } = this;
    // The label, the number and the icon in the console's own ink. The tile was indigo and the trend a
    // literal green or red, on a card that follows the scheme in every other respect.
    const stat = AdminClass.of('stat');
    const body = (
      <>
        <div className={`${stat}__top`}>
          <span className={`${stat}__label`}>{title}</span>
          {icon ? <span className={`${stat}__icon`} data-tone={this.tone} aria-hidden="true">{icon}</span> : null}
        </div>
        <div className={`${stat}__bottom`}>
          <span className={`${stat}__value`}>{value}</span>
          {trend ? <span className={`${stat}__trend`} data-up={(trend.isGood ?? trend.isPositive) ? 'true' : 'false'}>{trend.isPositive ? '↑' : '↓'} {trend.label ?? `${Math.abs(trend.value)}%`}</span> : null}
        </div>
        {note ? <p className={`${stat}__note`}>{note}</p> : null}
      </>
    );
    const name = `${AdminClass.SURFACE} ${stat}`;
    if (this.href) return <AdminLink href={this.href} className={`${name} ${stat}--way`}>{body}</AdminLink>;
    if (this.onClick) return <button type="button" onClick={this.onClick} aria-pressed={this.selected} className={`${name} ${stat}--way`}>{body}</button>;
    return <div className={name}>{body}</div>;
  }
}
