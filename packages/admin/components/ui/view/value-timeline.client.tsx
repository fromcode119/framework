import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';
import { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';
import { IValueTimelineStep } from '@/components/ui/interfaces/value-timeline-step.interface';

/**
 * A value that changes on dates: what it is NOW, large, and under it what it was, is and will be.
 *
 * The large value is always the one in force, so a change that has come is never read as "still the old
 * one, with a new one listed below". The caller says which stretch is which; this knows nothing of what
 * the value means. In a narrow card the strip stands upright, one stretch to a line.
 */
export class ValueTimeline extends PureReactor {
  @prop declare current: ReactNode;
  /** The usual value, struck through beside the current one while something else is in force. */
  @prop declare instead?: ReactNode;
  /** The mark beside the current value (a Badge). */
  @prop declare mark?: ReactNode;
  /** One line under it: what comes next. */
  @prop declare note?: ReactNode;
  /** What makes a change, at the end of the first line (a Button). */
  @prop declare action?: ReactNode;
  @prop declare steps: IValueTimelineStep[];
  /** What the strip is, for a screen reader. */
  @prop declare label: string;
  @prop declare className?: string;

  private renderStep(step: IValueTimelineStep): ReactNode {
    const name = AdminClass.of('timeline');
    const state = ValueTimelineState.resolve(step.state);
    const inner = (
      <>
        <span className={`${name}__bar`} aria-hidden="true" />
        <span className={`${name}__value`}>{step.value}</span>
        <span className={`${name}__when`}>{step.when}</span>
        {step.tag ? <span className={`${name}__tag`}>{step.tag}</span> : null}
      </>
    );
    return (
      <li key={step.key} className={`${name}__item`} aria-current={state === ValueTimelineState.NOW ? 'true' : undefined}>
        {step.onOpen
          ? <button type="button" className={`${name}__step`} data-state={state.value} data-accent={step.accent || undefined} onClick={step.onOpen}>{inner}</button>
          : <div className={`${name}__step`} data-state={state.value} data-accent={step.accent || undefined}>{inner}</div>}
      </li>
    );
  }

  render(): ReactNode {
    const name = AdminClass.of('timeline');
    return (
      <div className={`${name} ${this.className ?? ''}`}>
        <div className={`${name}__top`}>
          <div className={`${name}__head`}>
            <div className={`${name}__current`}>
              <span>{this.current}</span>
              {this.instead ? <s>{this.instead}</s> : null}
              {this.mark}
            </div>
            {this.note ? <p className={`${name}__note`}>{this.note}</p> : null}
          </div>
          {this.action}
        </div>
        {this.steps.length > 1 ? <ol className={`${name}__line`} aria-label={this.label}>{this.steps.map((step) => this.renderStep(step))}</ol> : null}
      </div>
    );
  }
}
