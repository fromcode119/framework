import { KeyboardEvent, ReactNode, createRef } from 'react';
import { Reactor, bound, state } from '@fromcode119/react-class-components';
import { DateText } from '@react/controls/date-text';
import { IDateCalendarProps } from '@react/controls/interfaces/date-calendar-props.interface';

/**
 * A calendar for a date in the past. It asks for the year, then the month, then the day, so nobody pages back
 * through the months to 1980; with a date already in the field it opens on that month.
 */
export class DateCalendar extends Reactor<Pick<IDateCalendarProps, keyof IDateCalendarProps>> {
  /** How far down the list of years the calendar opens: most people it asks were born around then. */
  private static readonly OPENS_YEARS_AGO = 40;

  private readonly today = new Date();
  private readonly root = createRef<HTMLDivElement>();
  @state year: number = Number(this.props.value.slice(0, 4)) || 0;
  @state month: number = Number(this.props.value.slice(5, 7)) || 0;

  componentDidMount(): void {
    this.settle();
    this.root.current?.scrollIntoView({ block: 'nearest' });
  }

  /** Puts the focus on the chosen cell of the grid now shown, or on the first one. */
  private settle(): void {
    const cells = this.cells();
    const start = cells.find((cell) => cell.tabIndex === 0) ?? cells[0];
    start?.focus({ preventScroll: true });
    const list = start?.parentElement;
    if (list && list.scrollHeight > list.clientHeight) list.scrollTop = start.offsetTop - list.offsetTop - (list.clientHeight - start.offsetHeight) / 2;
  }

  private cells(): HTMLButtonElement[] {
    return Array.from(this.root.current?.querySelectorAll<HTMLButtonElement>('.fc-cal__cell:not(:disabled)') ?? []);
  }

  private show(year: number, month: number): void {
    this.setState({ year, month }, () => this.settle());
  }

  private turn(months: number): void {
    const date = new Date(Date.UTC(this.year, this.month - 1 + months, 1));
    if (this.reaches(date.getUTCFullYear(), date.getUTCMonth() + 1)) this.setState({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 });
  }

  private reaches(year: number, month: number): boolean {
    return year >= DateText.FIRST_YEAR && Date.UTC(year, month - 1, 1) <= this.today.getTime();
  }

  @bound private onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.props.onClose();
      return;
    }
    const cells = this.cells();
    const at = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const row = !this.year ? 4 : !this.month ? 3 : 7;
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row, Home: -at, End: cells.length - 1 - at };
    if (!(event.key in steps)) return;
    event.preventDefault();
    cells[Math.min(cells.length - 1, Math.max(0, at + steps[event.key]))]?.focus();
  }

  private name(options: Intl.DateTimeFormatOptions, year: number, month: number, day: number = 1): string {
    return new Intl.DateTimeFormat(this.props.locale || undefined, { ...options, calendar: 'gregory', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)));
  }

  /** The day this language's week starts on, 1 for Monday. */
  private get firstWeekday(): number {
    const locale = new Intl.Locale(this.props.locale || 'en') as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    return (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1;
  }

  private renderCell(label: string, key: number, chosen: boolean, start: boolean, disabled: boolean, onClick: () => void, spoken?: string): ReactNode {
    return (
      <button
        key={key} type="button" className={`fc-cal__cell${chosen ? ' is-chosen' : ''}`} aria-pressed={chosen} aria-label={spoken}
        tabIndex={start ? 0 : -1} disabled={disabled} onClick={onClick}
      >
        {label}
      </button>
    );
  }

  private renderYears(): ReactNode {
    const last = this.today.getFullYear();
    const chosen = Number(this.props.value.slice(0, 4));
    const start = chosen || last - DateCalendar.OPENS_YEARS_AGO;
    return (
      <div className="fc-cal__grid fc-cal__grid--years">
        {Array.from({ length: last - DateText.FIRST_YEAR + 1 }, (_, index) => last - index)
          .map((year) => this.renderCell(String(year), year, year === chosen, year === start, false, () => this.show(year, 0)))}
      </div>
    );
  }

  private renderMonths(): ReactNode {
    const chosen = this.props.value.startsWith(String(this.year)) ? Number(this.props.value.slice(5, 7)) : 0;
    return (
      <div className="fc-cal__grid fc-cal__grid--months">
        {Array.from({ length: 12 }, (_, index) => index + 1)
          .map((month) => this.renderCell(this.name({ month: 'long' }, this.year, month), month, month === chosen, month === (chosen || 1), !this.reaches(this.year, month), () => this.show(this.year, month)))}
      </div>
    );
  }

  private renderDays(): ReactNode {
    const { year, month, firstWeekday } = this;
    const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() - firstWeekday + 7) % 7;
    const isoOf = (day: number): string | null => DateText.iso(year, month, day, this.today);
    const days = Array.from({ length: count }, (_, index) => index + 1);
    const chosen = days.find((day) => isoOf(day) === this.props.value.slice(0, 10)) ?? 0;
    return (
      <div className="fc-cal__grid fc-cal__grid--days">
        {/* 1 January 2024 was a Monday. */}
        {Array.from({ length: 7 }, (_, index) => <span key={`w${index}`} className="fc-cal__weekday" aria-hidden="true">{this.name({ weekday: 'short' }, 2024, 1, firstWeekday + index)}</span>)}
        {Array.from({ length: lead }, (_, index) => <span key={`e${index}`} />)}
        {days.map((day) => this.renderCell(String(day), day, day === chosen, day === (chosen || 1), !isoOf(day), () => this.props.onPick(isoOf(day) as string), this.name({ day: 'numeric', month: 'long', year: 'numeric' }, year, month, day)))}
      </div>
    );
  }

  private renderTurn(months: number, label: string, path: string): ReactNode {
    const to = new Date(Date.UTC(this.year, this.month - 1 + months, 1));
    return (
      <button type="button" className="fc-cal__turn" aria-label={label} disabled={!this.reaches(to.getUTCFullYear(), to.getUTCMonth() + 1)} onClick={() => this.turn(months)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
      </button>
    );
  }

  private renderHead(): ReactNode {
    const { t } = this.props;
    if (!this.year) return <strong className="fc-cal__title">{t('controls.date.chooseYear', 'Choose a year')}</strong>;
    const back = (
      <button type="button" className="fc-cal__back" onClick={() => this.show(0, 0)}>
        {this.month ? this.name({ month: 'long', year: 'numeric' }, this.year, this.month) : this.year}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    );
    if (!this.month) return <><strong className="fc-cal__title">{t('controls.date.chooseMonth', 'Choose a month')}</strong>{back}</>;
    return (
      <>
        {this.renderTurn(-1, t('controls.date.previousMonth', 'Previous month'), 'm15 18-6-6 6-6')}
        {back}
        {this.renderTurn(1, t('controls.date.nextMonth', 'Next month'), 'm9 18 6-6-6-6')}
      </>
    );
  }

  render(): ReactNode {
    return (
      <div className="fc-pop fc-cal" role="dialog" aria-label={this.props.t('controls.date.calendar', 'Calendar')} ref={this.root} onKeyDown={this.onKeyDown} onMouseDown={(event) => event.preventDefault()}>
        <div className="fc-cal__head">{this.renderHead()}</div>
        {!this.year ? this.renderYears() : !this.month ? this.renderMonths() : this.renderDays()}
      </div>
    );
  }
}
