import { ReactNode } from 'react';
import { prop, state } from '@fromcode119/react-class-components';
import { PluginComponent } from '@react/view/plugin-component.client';
import { BirthDateParts } from '@react/account/birth-date-parts';

/** The sign-up form's birth date as three typed numbers, styled like the form. Reports '' for none, null while it is not a real date. */
export class AuthBirthDateField extends PluginComponent {
  @prop declare label: string;
  @prop declare onChange: (value: string | null) => void;
  /** The date to start from, as stored; a new one needs a new `key`. */
  @prop declare value?: string;
  @state parts: BirthDateParts = BirthDateParts.from(String((this.props as { value?: string }).value ?? ''));

  private type(name: string, value: string): void {
    const parts = this.parts.with(name, value);
    this.setState({ parts });
    this.onChange(parts.toIso());
  }

  render(): ReactNode {
    return (
      <div className="fc-auth__field" role="group" aria-label={this.label}>
        <span className="fc-auth__label" aria-hidden="true">{this.label}</span>
        <span className="fc-auth__date">
          {BirthDateParts.order(this.locale).map((name) => (
            <label key={name} className={`fc-auth__date-part fc-auth__date-part--${name}`}>
              <input
                className="fc-auth__input"
                type="text"
                inputMode="numeric"
                autoComplete={`bday-${name}`}
                aria-label={this.t(`auth.date.${name}`, undefined, BirthDateParts.LABELS[name])}
                placeholder={this.t(`auth.date.${name}`, undefined, BirthDateParts.LABELS[name])}
                value={this.parts[name]}
                onChange={(event) => this.type(name, event.target.value)}
              />
            </label>
          ))}
        </span>
      </div>
    );
  }
}
