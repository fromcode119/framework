import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { ChangeEvent, InputHTMLAttributes, ReactNode } from 'react';
import { PureReactor, bound, prop, ref } from '@fromcode119/react-class-components';
import { Ref } from '@fromcode119/react-class-components';
import { UiFieldUtils } from '@/lib/ui';
import { FieldErrorMark } from '@/components/ui/view/field-error-mark.client';
import { DateTimePicker } from '@/components/ui/date-time-picker/view/index.client';
import { DateTimePickerGranularity } from '@/components/ui/date-time-picker/enums/date-time-picker-granularity.enum';

export class Input extends PureReactor {
  /** JSX props — the declared @prop fields, so call sites are type-checked without a <Props> generic. */
  declare props: Pick<Input, 'label' | 'error' | 'className' | 'inputClassName' | 'size' | 'value'> & Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'value'>

  @ref private declare elementRef: Ref<HTMLInputElement>;

  /** Focus the underlying field. A class-component ref hands back this instance, not the DOM node. */
  focus(): void {
    this.elementRef.current?.focus();
  }

  @prop declare label?: string;
  @prop declare error?: string;
  @prop declare className?: string;
  @prop declare inputClassName?: string;
  @prop declare size?: FieldSize;
  @prop declare value?: InputHTMLAttributes<HTMLInputElement>['value'];

  private get rest(): Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'value'> {
    const { label, error, className, inputClassName, size, value, ...props } = this.props as Record<string, unknown>;
    return props as Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'value'>;
  }

  /** Normalize the value to a string/number, handling objects if they slip through. */
  private get normalizedValue(): InputHTMLAttributes<HTMLInputElement>['value'] {
    const value = this.value;
    if (value === null || value === undefined) return '';
    if (typeof value === 'object' && !Array.isArray(value)) {
      return (value as any).label || (value as any).name || (value as any).title || (value as any).slug || (value as any).value || (value as any).id || '';
    }
    return value;
  }

  /**
   * The browser's own date and time boxes follow the computer's language and look like nothing else in
   * the console, so a field asking for one is drawn with the console's picker instead.
   */
  private static readonly PICKERS: Readonly<Record<string, DateTimePickerGranularity>> = {
    date: DateTimePickerGranularity.DATE,
    time: DateTimePickerGranularity.TIME,
    month: DateTimePickerGranularity.MONTH,
  };

  /** The picker answers with a value; the caller listens for an input's change event, so it gets one. */
  @bound private picked(value: string | null): void {
    const target = { value: value ?? '', name: this.rest.name ?? '' };
    this.rest.onChange?.({ target, currentTarget: target } as unknown as ChangeEvent<HTMLInputElement>);
  }

  private picker(granularity: DateTimePickerGranularity): ReactNode {
    return (
      <div className={`fc-field-stack w-full ${this.className ?? ''}`} role="group" aria-label={this.label || this.rest['aria-label']}>
        {this.label ? (
          <span className={UiFieldUtils.TEXT.LABEL}>
            {this.label}
            {this.rest.required ? <span className="fc-tone-danger ms-1" aria-hidden="true">*</span> : null}
          </span>
        ) : null}
        <DateTimePicker value={String(this.normalizedValue ?? '')} granularity={granularity} size={this.size} error={this.error}
          disabled={this.rest.disabled || this.rest.readOnly} placeholder={this.rest.placeholder} onChange={this.picked} />
      </div>
    );
  }

  render(): ReactNode {
    const granularity = Input.PICKERS[String(this.rest.type ?? '')];
    if (granularity) return this.picker(granularity);
    const className = this.className ?? '';
    const inputClassName = this.inputClassName ?? '';
    const size = this.size ?? FieldSize.MD;
    const error = this.error;
    const id = this.rest.id;

    return (
      <div className={`fc-field-stack w-full ${className}`}>
        {/* The label names the field for a screen reader and focuses it on a click: by `htmlFor` when the
            caller gave the field an id, otherwise by naming the field itself (no generated id, so the
            server and the browser render the same markup). */}
        {this.label && (
          <label className={UiFieldUtils.TEXT.LABEL} htmlFor={id} onClick={id ? undefined : () => this.focus()}>
            {this.label}
            {this.rest.required ? <span className="fc-tone-danger ms-1" aria-hidden="true">*</span> : null}
          </label>
        )}
        <div className="fc-field-wrap">
          <input
            ref={this.elementRef}
            {...this.rest}
            value={this.normalizedValue}
            aria-label={!id && this.label && !this.rest['aria-label'] ? this.label : this.rest['aria-label']}
            aria-invalid={error ? true : undefined}
            className={`${UiFieldUtils.getFieldClasses(size, inputClassName)} ${error ? 'fc-field--error' : ''}`}
          />
          {error ? <FieldErrorMark message={error} /> : null}
        </div>
      </div>
    );
  }
}
