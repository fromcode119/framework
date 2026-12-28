import { FocusEvent, ReactNode, createRef } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { PluginComponent } from '@react/view/plugin-component.client';
import '@react/controls/control-translations';
import { DateCalendar } from '@react/controls/date-calendar';
import { DateText } from '@react/controls/date-text';
import { IDateInputProps } from '@react/controls/interfaces/date-input-props.interface';

/** A past date in one box: typed the way the visitor writes it, or picked from the calendar beside it. */
export class DateInput extends PluginComponent<Pick<IDateInputProps, keyof IDateInputProps>> {
  private readonly root = createRef<HTMLSpanElement>();
  private readonly opener = createRef<HTMLButtonElement>();
  @state text: string = this.writing.write(this.props.value);
  @state open: boolean = false;

  private get writing(): DateText {
    return new DateText(this.locale);
  }

  componentDidUpdate(prev: Readonly<Pick<IDateInputProps, keyof IDateInputProps>>): void {
    if (prev.value !== this.props.value && this.writing.read(this.text) !== this.props.value.slice(0, 10)) this.text = this.writing.write(this.props.value);
  }

  private type(value: string): void {
    // Only what is added is shaped; whoever deletes a separator is not given it back.
    const text = value.length > this.text.length ? this.writing.typed(value) : value;
    this.text = text;
    this.props.onChange(this.writing.read(text));
  }

  @bound private pick(iso: string): void {
    this.setState({ text: this.writing.write(iso) });
    this.props.onChange(iso);
    this.close();
  }

  @bound private close(): void {
    this.setState({ open: false }, () => this.opener.current?.focus());
  }

  @bound private onBlur(event: FocusEvent): void {
    if (this.open && !this.root.current?.contains(event.relatedTarget as Node | null)) this.open = false;
  }

  private readonly word = (key: string, fallback: string): string => this.t(key, undefined, fallback);

  render(): ReactNode {
    const { id, inputClass, autoComplete, invalid } = this.props;
    const letters = { day: this.word('controls.date.day', 'dd'), month: this.word('controls.date.month', 'mm'), year: this.word('controls.date.year', 'yyyy') };
    return (
      <span className="fc-date" ref={this.root} onBlur={this.onBlur}>
        <input
          id={id} className={`${inputClass} fc-date__input`} type="text" inputMode="numeric" autoComplete={autoComplete || 'off'}
          placeholder={this.writing.shape(letters)} aria-invalid={invalid || undefined}
          value={this.text} onChange={(event) => this.type(event.target.value)}
        />
        <button type="button" className="fc-date__open" ref={this.opener} aria-label={this.word('controls.date.open', 'Open the calendar')} aria-haspopup="dialog" aria-expanded={this.open} onClick={() => { this.open = !this.open; }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        </button>
        {this.open ? <DateCalendar value={this.writing.read(this.text) || ''} locale={this.locale} t={this.word} onPick={this.pick} onClose={this.close} /> : null}
      </span>
    );
  }
}
