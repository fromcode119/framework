import { describe, expect, it } from 'vitest';
import { LimitValue } from '@/components/ui/limit-value';

describe('LimitValue', () => {
  it('reads nothing, 0 and -1 as no limit', () => {
    for (const stored of [null, undefined, '', 0, '0', -1, '-1', 'x', 1.5]) expect(LimitValue.of(stored)).toBeNull();
  });

  it('reads a whole number, however it is stored', () => {
    expect(LimitValue.of(3)).toBe(3);
    expect(LimitValue.of('30')).toBe(30);
  });
});
