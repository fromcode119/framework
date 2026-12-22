/**
 * A birth date as the three numbers a person types. A birth date is remembered, not looked up, so it is
 * typed as day, month and year; a calendar makes someone born in 1980 page back through decades.
 */
export class BirthDateParts {
  static readonly NAMES = ['day', 'month', 'year'] as const;

  constructor(readonly day: string = '', readonly month: string = '', readonly year: string = '') {}

  /** From a stored date (`1980-04-12`, with or without a time). Anything else is an empty date. */
  static from(value: string): BirthDateParts {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim());
    return match ? new BirthDateParts(String(Number(match[3])), String(Number(match[2])), match[1]) : new BirthDateParts();
  }

  /** The order this language writes a date in: day first in most, month first in American English. */
  static order(locale: string): Array<(typeof BirthDateParts.NAMES)[number]> {
    const written = new Intl.DateTimeFormat(locale || undefined, { day: 'numeric', month: 'numeric', year: 'numeric' })
      .formatToParts(new Date(2000, 0, 2)).map((part) => part.type as string);
    return [...BirthDateParts.NAMES].sort((a, b) => written.indexOf(a) - written.indexOf(b));
  }

  /** What this language calls the part ("Day", "Ден"), as a label. */
  static label(name: string, locale: string): string {
    const word = new Intl.DisplayNames([locale || 'en'], { type: 'dateTimeField' }).of(name) || name;
    return word.charAt(0).toLocaleUpperCase(locale || undefined) + word.slice(1);
  }

  with(name: string, value: string): BirthDateParts {
    const digits = value.replace(/\D/g, '').slice(0, name === 'year' ? 4 : 2);
    return new BirthDateParts(name === 'day' ? digits : this.day, name === 'month' ? digits : this.month, name === 'year' ? digits : this.year);
  }

  /** The date to store; '' when all three are empty (no birth date), null when it is not a real past date. */
  toIso(now: Date = new Date()): string | null {
    if (!this.day && !this.month && !this.year) return '';
    if (this.year.length !== 4) return null;
    const [year, month, day] = [Number(this.year), Number(this.month), Number(this.day)];
    const date = new Date(Date.UTC(year, month - 1, day));
    const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    if (!real || date.getTime() > now.getTime()) return null;
    return `${this.year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
}
