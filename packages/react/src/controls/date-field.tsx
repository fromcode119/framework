import { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountClass } from '@react/account/account-class';
import { DateInput } from '@react/controls/date-input';

/** A past date in an account form: typed or picked from a calendar. Reports the stored form, '' for none, or null while it is not a real date. */
export class DateField extends PluginComponent {
  private static sequence = 0;
  @prop declare label: string;
  @prop declare value: string;
  @prop declare error?: string;
  /** What the browser may fill in (`bday`); nothing for a date that is not about the visitor. */
  @prop declare autoComplete?: string;
  @prop declare onChange: (value: string | null) => void;
  private readonly id = `fc-date-${++DateField.sequence}`;

  render(): ReactNode {
    return (
      <div className={AccountClass.of('field')}>
        <label htmlFor={this.id}>{this.label}</label>
        <span className={AccountClass.of('control')}>
          <DateInput id={this.id} value={String(this.value ?? '')} inputClass={AccountClass.of('input')} autoComplete={this.autoComplete} invalid={Boolean(this.error)} onChange={this.onChange} />
          {this.error ? <span className={AccountClass.of('error')} role="alert">{this.error}</span> : null}
        </span>
      </div>
    );
  }
}
