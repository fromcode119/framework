import { ReactNode } from 'react';
import { prop, state } from '@fromcode119/react-class-components';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountClass } from '@react/account/account-class';
import { BirthDateParts } from '@react/account/birth-date-parts';

/** A date as three typed numbers, in the visitor's own order. Reports the stored form, '' for none, or null while it is not a real date. */
export class DateField extends PluginComponent {
  @prop declare label: string;
  @prop declare value: string;
  @prop declare error?: string;
  @prop declare onChange: (value: string | null) => void;
  @state parts: BirthDateParts = BirthDateParts.from(String(this.props.value ?? ''));

  private type(name: string, value: string): void {
    const parts = this.parts.with(name, value);
    this.setState({ parts });
    this.onChange(parts.toIso());
  }

  /** What the browser may fill in; nothing for a date that is not about the visitor. */
  protected autoComplete(_name: string): string {
    return 'off';
  }

  render(): ReactNode {
    return (
      <div className={AccountClass.of('field')} role="group" aria-label={this.label}>
        <span aria-hidden="true">{this.label}</span>
        <span className={AccountClass.of('date')}>
          {BirthDateParts.order(this.locale).map((name) => (
            <label key={name} className={AccountClass.of('date-part', name)}>
              <small>{this.t(`account.date.${name}`, undefined, BirthDateParts.LABELS[name])}</small>
              <input
                className={AccountClass.of('input')}
                type="text"
                inputMode="numeric"
                autoComplete={this.autoComplete(name)}
                aria-invalid={this.error ? true : undefined}
                value={this.parts[name]}
                onChange={(event) => this.type(name, event.target.value)}
              />
            </label>
          ))}
          {this.error ? <span className={AccountClass.of('error')} role="alert">{this.error}</span> : null}
        </span>
      </div>
    );
  }
}
