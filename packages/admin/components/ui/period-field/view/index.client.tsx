import { ReactNode } from 'react';
import { DayPicker, Matcher } from 'react-day-picker';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Tabs } from '@/components/ui/view/tabs.client';
import { Hint } from '@/components/ui/view/hint.client';
import { DateTimePickerConstants } from '@/components/ui/date-time-picker/constants/date-time-picker.constants';
import { DateTimePickerDayClassNames } from '@/components/ui/date-time-picker/day-classnames';
import { DateTimePickerJumpView } from '@/components/ui/date-time-picker/view/jump-view.client';
import { DateTimePickerMonthBar } from '@/components/ui/date-time-picker/view/month-bar.client';
import { IPeriodValue } from '@/components/ui/period-field/interfaces/period-value.interface';
import { PeriodSelection } from '@/components/ui/period-field/period-selection';
import { TimezoneUtils } from '@/lib/timezone';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * From when to when: at once or on a date, without an end or until a date, with ONE calendar for both.
 *
 * Two date fields asked for the same month twice and let an end stand before its start. Here the first
 * pick starts the period and the second ends it, and the days between are drawn. The value is calendar
 * days; an edge set to "on a date" and not picked yet is `''`, so a caller can tell it from "no end".
 */
export class PeriodField extends AdminComponent {
  @prop declare value: IPeriodValue;
  @prop declare onChange: (value: IPeriodValue) => void;
  /** The first day that can be picked. */
  @prop declare min?: string;
  /** The period has begun: its start reads, and only its end is picked. */
  @prop declare startFixed?: boolean;
  @prop declare error?: string;

  /** The month turned to; until then the period's own month is on show. */
  @state private turnedTo: Date | null = null;
  @state private jumping = false;

  private get month(): Date {
    return this.turnedTo ?? PeriodSelection.dateOf(this.value.start) ?? PeriodSelection.dateOf(this.value.end) ?? PeriodSelection.dateOf(this.min) ?? new Date();
  }

  @bound private chooseStart(id: string): void {
    this.onChange({ ...this.value, start: id === 'date' ? '' : null });
  }

  @bound private chooseEnd(id: string): void {
    this.onChange({ ...this.value, end: id === 'date' ? '' : null });
  }

  @bound private pick(date: Date): void {
    const day = PeriodSelection.dayOf(date);
    if (this.min && day < this.min) return;
    this.onChange(PeriodSelection.pick(this.value, day, this.startFixed));
  }

  @bound private shiftMonth(offset: number): void {
    this.turnedTo = new Date(this.month.getFullYear(), this.month.getMonth() + offset, 1);
  }

  @bound private shiftYear(offset: number): void {
    this.shiftMonth(offset * 12);
  }

  @bound private jumpTo(monthIndex: number): void {
    this.turnedTo = new Date(this.month.getFullYear(), monthIndex, 1);
    this.jumping = false;
  }

  @bound private showMonth(month: Date): void {
    this.turnedTo = month;
  }

  @bound private toggleJump(): void {
    this.jumping = !this.jumping;
  }

  /** The picked days in words, or the ask for one. */
  private get chosen(): string {
    const format = new Intl.DateTimeFormat(TimezoneUtils.resolveSystemLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
    const start = PeriodSelection.dateOf(this.value.start);
    const end = PeriodSelection.dateOf(this.value.end);
    if (start && end && start <= end) return format.formatRange(start, end);
    const one = start ?? end;
    const ask = AdminI18n.t('ui.date.selectDate');
    if (!one) return ask;
    // One day of two picked: the other is still asked for, or the reader takes the period as done.
    return this.value.start === '' || this.value.end === '' ? `${format.format(one)} – ${ask}` : format.format(one);
  }

  private get modifiers(): Record<string, Matcher | undefined> {
    const from = PeriodSelection.dateOf(this.value.start);
    const to = PeriodSelection.dateOf(this.value.end);
    const span = from && to && from < to ? { from, to } : undefined;
    return { edge: [from, to].filter(Boolean) as Date[], within: span, first: span?.from, last: span?.to };
  }

  private renderChoice(edge: 'start' | 'end'): ReactNode {
    const label = AdminI18n.t(edge === 'start' ? 'ui.period.starts' : 'ui.period.ends');
    const open = AdminI18n.t(edge === 'start' ? 'ui.period.atOnce' : 'ui.period.noEnd');
    const locked = edge === 'start' && Boolean(this.startFixed);
    return (
      <div className="fc-period__edge">
        <span className="fc-field-label">{label}</span>
        <Tabs
          className="fc-tabs--segmented"
          label={label}
          value={this.value[edge] === null ? 'open' : 'date'}
          onChange={edge === 'start' ? this.chooseStart : this.chooseEnd}
          tabs={[{ id: 'open', label: open, disabled: locked }, { id: 'date', label: AdminI18n.t('ui.period.onDate'), disabled: locked }]}
        />
      </div>
    );
  }

  private renderCalendar(): ReactNode {
    const min = PeriodSelection.dateOf(this.min);
    return (
      <div className="fc-period__calendar">
        <DateTimePickerMonthBar visibleMonth={this.month} isJumpViewOpen={this.jumping} onShiftMonth={this.shiftMonth} onToggleJumpView={this.toggleJump} />
        {this.jumping ? (
          <DateTimePickerJumpView theme={this.theme} visibleMonth={this.month} onShiftYear={this.shiftYear} onJumpMonthSelect={this.jumpTo} />
        ) : (
          <DayPicker
            month={this.month}
            onMonthChange={this.showMonth}
            onDayClick={this.pick}
            disabled={min ? { before: min } : undefined}
            showOutsideDays={false}
            weekStartsOn={DateTimePickerConstants.firstWeekday()}
            modifiers={this.modifiers}
            modifiersClassNames={{ edge: 'fc-cal--on', within: 'fc-cal--within', first: 'fc-cal--first', last: 'fc-cal--last' }}
            classNames={DateTimePickerDayClassNames.build(this.theme)}
            formatters={{ formatWeekdayName: (weekday: Date) => DateTimePickerConstants.weekdayLabel(weekday) }}
          />
        )}
      </div>
    );
  }

  render(): ReactNode {
    const dated = this.value.start !== null || this.value.end !== null;
    return (
      <div className="fc-period">
        {this.renderChoice('start')}
        {this.renderChoice('end')}
        {dated ? (
          <div className="fc-period__edge">
            <span className="fc-field-label" aria-live="polite">{this.chosen}</span>
            {this.renderCalendar()}
          </div>
        ) : null}
        {this.error ? <Hint variant="error">{this.error}</Hint> : null}
      </div>
    );
  }
}
