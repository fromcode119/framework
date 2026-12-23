import { CoercionUtils } from '@fromcode119/core';

/** The moment a site sold now is promised for: so many hours on, with the days nobody works left out. */
export class ReadyPromise {
  private static readonly HOUR = 3_600_000;
  private static readonly MOST_DAYS = 100;

  constructor(readonly hours: number, readonly daysOff: readonly string[], private readonly timeZone: string) {}

  /** The dates as kept, each once and in order; whatever is not a date is left out. */
  static dates(value: unknown): string[] {
    const given = Array.isArray(value) ? value : CoercionUtils.toString(value).split(',');
    const dates = given.map((entry) => CoercionUtils.toString(entry).trim().slice(0, 10)).filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry) && !Number.isNaN(Date.parse(entry)));
    return [...new Set(dates)].sort().slice(0, ReadyPromise.MOST_DAYS);
  }

  /** As an ISO moment; '' when no time is promised. */
  from(now: number): string {
    if (!this.hours) return '';
    const today = this.day(now);
    let ready = now + this.hours * ReadyPromise.HOUR;
    for (const off of this.daysOff) if (off >= today && off <= this.day(ready)) ready += 24 * ReadyPromise.HOUR;
    return new Date(ready).toISOString();
  }

  /** The date a moment falls on where the site is. */
  private day(moment: number): string {
    return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: this.timeZone || undefined }).format(new Date(moment));
  }
}
