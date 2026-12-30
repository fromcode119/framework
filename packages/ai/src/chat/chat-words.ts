import { AiText } from '@ai/i18n/ai-text';

/** Values and dates the way a person reads them, in the console's language. */
export class ChatWords {
  private static readonly DAY = 86400000;

  /** A field's value as text: a yes or no in words, HTML without its tags, a structure laid out in lines. */
  static value(value: unknown): string {
    if (value === null || value === undefined || value === '') return AiText.t('ai.valueEmpty');
    if (typeof value === 'boolean') return AiText.t(value ? 'ai.valueYes' : 'ai.valueNo');
    // Not grouped: a year and a number of a record are numbers too.
    if (typeof value === 'number') return value.toLocaleString(document.documentElement.lang || undefined, { useGrouping: false, maximumFractionDigits: 20 });
    if (typeof value === 'object') return JSON.stringify(value, null, 2);
    const text = String(value);
    return /<\/?[a-z][^>]*>/i.test(text) ? ChatWords.withoutTags(text) : text;
  }

  /** What something is done with, one line for each: its name and its value. */
  static details(value: unknown): string {
    const entries = Object.entries(value && typeof value === 'object' ? value : {});
    return entries.map(([name, entry]) => `${name}: ${ChatWords.inLine(entry)}`).join('\n');
  }

  private static inLine(value: unknown): string {
    if (Array.isArray(value)) return value.map(ChatWords.inLine).join('; ');
    if (value && typeof value === 'object') return Object.entries(value).map(([name, entry]) => `${name} ${ChatWords.inLine(entry)}`).join(', ');
    // As it will be sent, tags and all: a link left out here would be approved unseen.
    return typeof value === 'string' && value ? value : ChatWords.value(value);
  }

  /** Whether two values that differ would read the same without their tags, so the tags have to be shown. */
  static differOnlyInTags(before: unknown, after: unknown): boolean {
    return before !== after && ChatWords.value(before) === ChatWords.value(after);
  }

  private static withoutTags(html: string): string {
    const body = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/li|\/h\d|\/div)\b[^>]*>/gi, '$&\n'), 'text/html').body;
    return (body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim() || html;
  }

  /** Today by its hour, the last days by name, anything older by date. */
  static when(time: number, now: number = Date.now()): string {
    const locale = document.documentElement.lang || undefined;
    const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / ChatWords.DAY);
    if (days <= 0) return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(time);
    if (days < 7) return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-days, 'day');
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: days > 300 ? 'numeric' : undefined }).format(time);
  }
}
