/**
 * A past date as one line of text, in the visitor's own order and separator (12.04.1980, 04/12/1980), and back to
 * the stored form. The separators write themselves while digits are typed: a phone's number pad has none.
 */
export class DateText {
  static readonly PARTS = ['day', 'month', 'year'] as const;
  static readonly FIRST_YEAR = 1900;

  private readonly order: Array<(typeof DateText.PARTS)[number]>;
  private readonly separator: string;

  constructor(locale: string) {
    const written = new Intl.DateTimeFormat(locale || undefined, { day: '2-digit', month: '2-digit', year: 'numeric', calendar: 'gregory', numberingSystem: 'latn' })
      .formatToParts(new Date(2000, 0, 2));
    this.order = written.filter((part) => DateText.PARTS.includes(part.type as never)).map((part) => part.type as (typeof DateText.PARTS)[number]);
    const first = written.findIndex((part) => part.type === this.order[0]);
    this.separator = written[first + 1]?.value.trim() || '.';
  }

  /** The shape of the date, in the page's letters for a day, a month and a year. */
  shape(letters: Record<string, string>): string {
    return this.order.map((part) => letters[part]).join(this.separator);
  }

  /** A stored date (`1980-04-12`, with or without a time) as the visitor writes it; '' for anything else. */
  write(iso: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '').trim());
    if (!match) return '';
    const parts: Record<string, string> = { year: match[1], month: match[2], day: match[3] };
    return this.order.map((part) => parts[part]).join(this.separator);
  }

  /** What the field shows after a keystroke or a paste. */
  typed(text: string): string {
    const stored = this.write(text);
    if (stored) return stored;
    const clean = text.replace(/[^\d./\s-]/g, '').trimStart().slice(0, 14);
    if (this.order[0] !== 'year' && /^\d{4}\D/.test(clean)) return clean;
    const [first, second] = this.order.map((part) => (part === 'year' ? 4 : 2));
    return clean
      .replace(new RegExp(`^(\\d{${first}})(\\d)`), `$1${this.separator}$2`)
      .replace(new RegExp(`^(\\d{1,${first}}\\D+\\d{${second}})(\\d)`), `$1${this.separator}$2`);
  }

  /** The date to store; '' when nothing is written, null while it is not a real past date. */
  read(text: string, now: Date = new Date()): string | null {
    if (!text.trim()) return '';
    const numbers = text.split(/\D+/).filter(Boolean);
    if (numbers.length !== 3) return null;
    const order = numbers[0].length === 4 ? ['year', 'month', 'day'] : this.order;
    const part = (name: string): string => numbers[order.indexOf(name as never)];
    return part('year').length === 4 ? DateText.iso(Number(part('year')), Number(part('month')), Number(part('day')), now) : null;
  }

  /** The stored form of a year, a month (1-12) and a day; null when there is no such day, or it is not a past one. */
  static iso(year: number, month: number, day: number, now: Date = new Date()): string | null {
    const date = new Date(Date.UTC(year, month - 1, day));
    const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    if (!real || year < DateText.FIRST_YEAR || date.getTime() > now.getTime()) return null;
    return date.toISOString().slice(0, 10);
  }
}
