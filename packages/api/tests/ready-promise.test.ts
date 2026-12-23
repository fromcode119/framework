import { describe, expect, it } from 'vitest';
import { ReadyPromise } from '../src/services/tenants/ready-promise';

describe('the day a sold site is promised for', () => {
  const from = (hours: number, daysOff: string[], now: string, zone = 'Europe/London') => new ReadyPromise(hours, daysOff, zone).from(Date.parse(now));

  it('is so many hours on, and nothing when no time is promised', () => {
    expect(from(72, [], '2026-12-01T10:00:00Z')).toBe('2026-12-04T10:00:00.000Z');
    expect(from(0, ['2026-12-25'], '2026-12-23T10:00:00Z')).toBe('');
  });

  it('moves on by one day for each day off it runs through, those it moves onto included', () => {
    expect(from(72, ['2026-12-25', '2026-12-26', '2026-12-28'], '2026-12-23T10:00:00Z')).toBe('2026-12-29T10:00:00.000Z');
    expect(from(72, ['2026-12-22', '2027-01-01'], '2026-12-23T10:00:00Z')).toBe('2026-12-26T10:00:00.000Z');
  });

  it('reads a date where the site is', () => {
    expect(from(24, ['2026-12-26'], '2026-12-24T23:30:00Z', 'Europe/Sofia')).toBe('2026-12-26T23:30:00.000Z');
  });

  it('keeps real dates only, each once and in order', () => {
    expect(ReadyPromise.dates(['2026-12-26', '2026-12-25T00:00:00Z', 'soon', '2026-12-26'])).toEqual(['2026-12-25', '2026-12-26']);
    expect(ReadyPromise.dates('2027-01-01,')).toEqual(['2027-01-01']);
  });
});
