import { describe, expect, it } from 'vitest';
import { BirthDateParts } from '@react/account/birth-date-parts';

const typed = (day: string, month: string, year: string) => new BirthDateParts(day, month, year).toIso(new Date('2026-06-01T00:00:00Z'));

describe('a typed birth date', () => {
  it('reads the stored date and writes it back unchanged', () => {
    const parts = BirthDateParts.from('1980-04-02');
    expect([parts.day, parts.month, parts.year]).toEqual(['2', '4', '1980']);
    expect(parts.toIso()).toBe('1980-04-02');
  });

  it('is no date when empty, and refused when it does not exist, is unfinished or is in the future', () => {
    expect(typed('', '', '')).toBe('');
    expect(typed('29', '2', '2000')).toBe('2000-02-29');
    for (const [day, month, year] of [['30', '2', '2000'], ['1', '13', '1990'], ['1', '1', ''], ['1', '1', '90'], ['2', '6', '2026']]) {
      expect(typed(day, month, year)).toBeNull();
    }
  });

  it('keeps digits only and follows the language\'s order and words', () => {
    expect(new BirthDateParts().with('year', '19a805').year).toBe('1980');
    expect(BirthDateParts.order('bg')).toEqual(['day', 'month', 'year']);
    expect(BirthDateParts.order('en-US')).toEqual(['month', 'day', 'year']);
    expect(BirthDateParts.label('day', 'bg')).toBe('Ден');
  });
});
