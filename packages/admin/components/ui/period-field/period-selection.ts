import { IPeriodValue } from '@/components/ui/period-field/interfaces/period-value.interface';

/**
 * What picking a day in the one calendar does to a period, and the calendar's own days.
 *
 * Days are calendar days (`YYYY-MM-DD`), never instants: a period names days, and what moment a day
 * starts at belongs to whoever stores it. Each edge is `null` (at once / no end), `''` (on a date that is
 * not picked yet) or a day.
 */
export class PeriodSelection {
  static dayOf(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  /** The day as a local date at noon, where no clock change can move it to another day. */
  static dateOf(day: string | null | undefined): Date | undefined {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : undefined;
  }

  /**
   * With one edge on a date the pick is that edge. With both, the first pick starts the period and the
   * second ends it; a pick before the start moves the start, and a pick on a whole period starts a new one.
   * A fixed start is never moved: every pick is the end.
   */
  static pick(value: IPeriodValue, day: string, startFixed = false): IPeriodValue {
    if (startFixed || value.start === null) return value.end === null ? value : { ...value, end: day };
    if (value.end === null) return { ...value, start: day };
    if (!value.start || value.end) return { start: day, end: '' };
    return day < value.start ? { start: day, end: '' } : { start: value.start, end: day };
  }

  /** Both edges are settled: nothing is still waiting for a day. */
  static isComplete(value: IPeriodValue): boolean {
    return value.start !== '' && value.end !== '' && (!value.start || !value.end || value.start <= value.end);
  }
}
