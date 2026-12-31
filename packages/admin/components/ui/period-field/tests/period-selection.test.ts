import { describe, expect, it } from 'vitest';
import { PeriodSelection } from '@/components/ui/period-field/period-selection';

describe('PeriodSelection', () => {
  it('sets the one edge that is on a date', () => {
    expect(PeriodSelection.pick({ start: '', end: null }, '2027-01-01')).toEqual({ start: '2027-01-01', end: null });
    expect(PeriodSelection.pick({ start: '2027-01-01', end: null }, '2027-02-01')).toEqual({ start: '2027-02-01', end: null });
    expect(PeriodSelection.pick({ start: null, end: '' }, '2027-01-05')).toEqual({ start: null, end: '2027-01-05' });
  });

  it('starts with the first pick and ends with the second, on the same day too', () => {
    const first = PeriodSelection.pick({ start: '', end: '' }, '2027-02-13');
    expect(first).toEqual({ start: '2027-02-13', end: '' });
    expect(PeriodSelection.pick(first, '2027-02-15')).toEqual({ start: '2027-02-13', end: '2027-02-15' });
    expect(PeriodSelection.pick(first, '2027-02-13')).toEqual({ start: '2027-02-13', end: '2027-02-13' });
  });

  it('never leaves an end before its start', () => {
    expect(PeriodSelection.pick({ start: '2027-02-13', end: '' }, '2027-02-10')).toEqual({ start: '2027-02-10', end: '' });
    expect(PeriodSelection.pick({ start: '2027-02-13', end: '2027-02-15' }, '2027-03-01')).toEqual({ start: '2027-03-01', end: '' });
  });

  it('keeps a start that is fixed', () => {
    expect(PeriodSelection.pick({ start: '2027-02-13', end: '2027-02-15' }, '2027-02-20', true)).toEqual({ start: '2027-02-13', end: '2027-02-20' });
    expect(PeriodSelection.pick({ start: '2027-02-13', end: null }, '2027-02-20', true)).toEqual({ start: '2027-02-13', end: null });
  });

  it('is complete only when no edge waits for a day', () => {
    expect(PeriodSelection.isComplete({ start: null, end: null })).toBe(true);
    expect(PeriodSelection.isComplete({ start: '2027-02-13', end: '' })).toBe(false);
    expect(PeriodSelection.isComplete({ start: '', end: null })).toBe(false);
  });
});
