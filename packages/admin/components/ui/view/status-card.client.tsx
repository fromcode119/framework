import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';
import { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';
import { IStatusCardStep } from '@/components/ui/interfaces/status-card-step.interface';
import { StatusTone } from '@/components/ui/enums/status-tone.enum';

/**
 * How one thing is right now, said large: a mark, a headline, a line under it and the one thing to do.
 *
 * For a page whose first question is "is it all right?" — the answer is its largest words, not a badge
 * in a corner. While work runs, `steps` shows which part it is at; `body` holds what belongs to this
 * state, such as what a new version changes.
 */
export class StatusCard extends PureReactor {
  @prop declare tone: StatusTone | string;
  @prop declare icon: ReactNode;
  @prop declare title: ReactNode;
  /** The line under the headline. */
  @prop declare children?: ReactNode;
  /** What can be done about it, at the end (a Button); in a narrow card, under the text. */
  @prop declare action?: ReactNode;
  @prop declare steps?: IStatusCardStep[];
  /** What the steps are, for a screen reader. */
  @prop declare stepsLabel?: string;
  @prop declare body?: ReactNode;

  private renderStep(step: IStatusCardStep): ReactNode {
    const line = AdminClass.of('timeline');
    const state = ValueTimelineState.resolve(step.state);
    return (
      <li key={step.key} className={`${line}__item`} aria-current={state === ValueTimelineState.NOW ? 'step' : undefined}>
        <div className={`${line}__step`} data-state={state.value}>
          <span className={`${line}__bar`} aria-hidden="true" />
          <span className={`${line}__value`}>{step.label}</span>
        </div>
      </li>
    );
  }

  render(): ReactNode {
    const name = AdminClass.of('status-card');
    return (
      <section className={`${AdminClass.SURFACE} ${name}`} data-tone={StatusTone.resolve(this.tone).value}>
        <div className={`${name}__head`}>
          <span className={`${name}__mark`} aria-hidden="true">{this.icon}</span>
          <div className={`${name}__text`} role="status">
            <h2 className={`${name}__title`}>{this.title}</h2>
            {this.children ? <p className={`${name}__line`}>{this.children}</p> : null}
          </div>
          {this.action ? <div className={`${name}__action`}>{this.action}</div> : null}
        </div>
        {this.steps?.length ? (
          <div className={`${name}__body`}>
            <ol className={`${AdminClass.of('timeline')}__line`} aria-label={this.stepsLabel}>{this.steps.map((step) => this.renderStep(step))}</ol>
          </div>
        ) : null}
        {this.body ? <div className={`${name}__body`}>{this.body}</div> : null}
      </section>
    );
  }
}
