import { KeyboardEvent, ReactNode, createRef } from 'react';
import { Reactor, bound, state } from '@fromcode119/react-class-components';
import { ISelectFieldProps } from '@react/controls/interfaces/select-field-props.interface';

/**
 * A list to choose one thing from, drawn by the site instead of by the browser, so it has the same look
 * as the fields around it on every device. It keeps what the browser's own list does: arrows, Home, End,
 * Enter and Escape, typing the first letters, and closing when the focus leaves.
 */
export class SelectField extends Reactor {
  declare props: Pick<ISelectFieldProps, keyof ISelectFieldProps>;

  /** Typed letters join into one word while they come within this time. */
  private static readonly TYPING_MS = 700;
  private static sequence = 0;

  @state open: boolean = false;
  @state active: number = -1;

  private readonly root = createRef<HTMLSpanElement>();
  private readonly list = createRef<HTMLUListElement>();
  private readonly listId = `fc-select-${++SelectField.sequence}`;
  private typed = '';
  private typedAt = 0;

  private get chosen(): number {
    return this.props.options.findIndex((option) => option.value === this.props.value);
  }

  componentDidUpdate(): void {
    if (this.open) this.list.current?.children[this.active]?.scrollIntoView({ block: 'nearest' });
  }

  private show(index: number = Math.max(0, this.chosen)): void {
    if (!this.props.disabled && this.props.options.length) this.setState({ open: true, active: index });
  }

  @bound private toggle(): void {
    if (this.open) this.open = false;
    else this.show();
  }

  private pick(index: number): void {
    const option = this.props.options[index];
    this.open = false;
    if (option && option.value !== this.props.value) this.props.onChange(option.value);
  }

  @bound private onBlur(event: { relatedTarget: EventTarget | null }): void {
    if (!this.root.current?.contains(event.relatedTarget as Node | null)) this.open = false;
  }

  @bound private onKeyDown(event: KeyboardEvent): void {
    const last = this.props.options.length - 1;
    if (event.key === 'Tab') return;
    if (event.key === 'Escape') {
      if (this.open) event.preventDefault();
      this.open = false;
    } else if (event.key === 'Enter' || (event.key === ' ' && !this.typing())) {
      event.preventDefault();
      if (this.open) this.pick(this.active);
      else this.show();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (this.open) this.active = Math.min(last, Math.max(0, this.active + step));
      else this.show();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      this.show(event.key === 'Home' ? 0 : last);
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      this.typeAhead(event.key);
    }
  }

  private typing(): boolean {
    return Boolean(this.typed) && Date.now() - this.typedAt < SelectField.TYPING_MS;
  }

  private typeAhead(letter: string): void {
    this.typed = (this.typing() ? this.typed : '') + letter.toLocaleLowerCase();
    this.typedAt = Date.now();
    const index = this.props.options.findIndex((option) => option.label.toLocaleLowerCase().startsWith(this.typed));
    if (index >= 0) this.show(index);
  }

  render(): ReactNode {
    const { id, label, options, placeholder, disabled, required, className, style } = this.props;
    const chosen = options[this.chosen];
    return (
      <span className={`fc-select${this.open ? ' fc-select--open' : ''}`} ref={this.root} onBlur={this.onBlur}>
        <button
          type="button"
          id={id}
          role="combobox"
          className={`fc-select__field ${className || ''}`.trim()}
          style={style}
          disabled={disabled}
          aria-label={chosen ? `${label}: ${chosen.label}` : label}
          aria-haspopup="listbox"
          aria-expanded={this.open}
          aria-controls={this.listId}
          aria-required={required || undefined}
          aria-activedescendant={this.open ? `${this.listId}-${this.active}` : undefined}
          onClick={this.toggle}
          onKeyDown={this.onKeyDown}
        >
          <span className={chosen ? 'fc-select__value' : 'fc-select__value fc-select__value--none'}>{chosen?.label || placeholder}</span>
          <svg className="fc-select__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {this.open ? (
          <ul className="fc-select__list" id={this.listId} role="listbox" aria-label={label} ref={this.list}>
            {options.map((option, index) => (
              <li
                key={option.value}
                id={`${this.listId}-${index}`}
                role="option"
                aria-selected={option.value === this.props.value}
                className={`fc-select__option${index === this.active ? ' is-active' : ''}`}
                onMouseEnter={() => { this.active = index; }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => { event.preventDefault(); this.pick(index); }}
              >
                {option.label}
              </li>
            ))}
          </ul>
        ) : null}
      </span>
    );
  }
}
