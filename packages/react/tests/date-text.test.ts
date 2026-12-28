import { describe, expect, it } from 'vitest';
import { DateText } from '@react/controls/date-text';

describe('DateText', () => {
  const now = new Date('2026-06-01T12:00:00Z');
  const typing = (locale: string, keys: string): string => [...keys].reduce((text, key) => new DateText(locale).typed(text + key), '');

  it('writes a stored date in the language\'s own order and reads it back', () => {
    expect(new DateText('bg').write('1980-04-12T00:00:00.000Z')).toBe('12.04.1980');
    expect(new DateText('en-US').write('1980-04-12')).toBe('04/12/1980');
    expect(new DateText('sv').write('1980-04-12')).toBe('1980-04-12');
    expect(new DateText('bg').read('12.04.1980', now)).toBe('1980-04-12');
    expect(new DateText('en-US').read('4/12/1980', now)).toBe('1980-04-12');
  });

  it('puts the separators in as the digits come, and understands a pasted date', () => {
    expect(typing('bg', '12041980')).toBe('12.04.1980');
    expect(typing('bg', '1.4.1980')).toBe('1.4.1980');
    expect(typing('sv', '19800412')).toBe('1980-04-12');
    expect(new DateText('bg').typed('1980-04-12')).toBe('12.04.1980');
    expect(new DateText('bg').typed('12041980')).toBe('12.04.1980');
  });

  it('is no date when empty, and refused when unfinished, impossible, ahead or before 1900', () => {
    const read = (text: string) => new DateText('bg').read(text, now);
    expect(read(' ')).toBe('');
    expect(read('29.02.2000')).toBe('2000-02-29');
    for (const text of ['12.04', '12.04.80', '30.02.2000', '1.13.1990', '02.06.2026', '01.01.1899']) expect(read(text)).toBeNull();
  });
});
