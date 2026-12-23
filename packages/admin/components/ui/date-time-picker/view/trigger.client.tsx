import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { DateTimePickerGranularity } from '@/components/ui/date-time-picker/enums/date-time-picker-granularity.enum';
import { MouseEvent, ReactNode } from 'react';
import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { FieldErrorMark } from '@/components/ui/view/field-error-mark.client';
import { UiFieldUtils } from '@/lib/ui';
import { TimezoneUtils } from '@/lib/timezone';

export class DateTimePickerTrigger extends PureReactor {
  @prop declare granularity: DateTimePickerGranularity;
  @prop declare size: FieldSize;
  @prop declare isOpen: boolean;
  @prop declare disabled?: boolean;
  @prop declare error?: string;
  @prop declare value?: string;
  @prop declare utcDate: Date | null;
  @prop declare showTime: boolean;
  @prop declare placeholder: string;
  @prop declare timezone: string;
  @prop declare onToggle: () => void;
  @prop declare onClear: () => void;

  @bound handleToggle(): void {
    if (!this.disabled) this.onToggle();
  }

  @bound handleClear(e: MouseEvent): void {
    e.stopPropagation();
    this.onClear();
  }

  render(): ReactNode {
    const { size, isOpen, disabled, value, utcDate, showTime, placeholder, timezone } = this;

    return (
      <div
        onClick={this.handleToggle}
        className={`${UiFieldUtils.getFieldClasses(size, `cursor-pointer flex items-center justify-between transition-all duration-150 ${isOpen ? 'fc-field--open' : ''}`)} ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${this.error ? 'relative fc-field--error' : ''}`}
        data-invalid={this.error ? 'true' : undefined}
      >
        <div className="flex min-w-0 items-center gap-2">
           {this.granularity.isTimeOfDay
             ? <FrameworkIcons.Clock size={15} className="fc-tone-muted" />
             : <FrameworkIcons.Calendar size={15} className="fc-tone-muted" />}
           <span className={`truncate ${!value ? 'fc-tone-muted' : ''}`}>
             {value && !this.granularity.usesCalendar
               ? this.granularity.formatValue(value)
               : value && utcDate
               ? TimezoneUtils.formatSystemDate(
                   // The RAW value, not the pre-parsed Date: a literal `YYYY-MM-DD` must be
                   // recognized and rendered as that calendar day, not shifted through a timezone.
                   value,
                   showTime
                     ? { dateStyle: 'medium', timeStyle: 'short' }
                     : { dateStyle: 'medium' },
                   placeholder,
                   timezone
                 )
               : placeholder}
           </span>
        </div>
        {value && !disabled && (
          <div
            onClick={this.handleClear}
            className="fc-btn fc-btn--icon"
          >
            <FrameworkIcons.Close size={15} />
          </div>
        )}
        {this.error ? <FieldErrorMark message={this.error} /> : null}
      </div>
    );
  }
}
