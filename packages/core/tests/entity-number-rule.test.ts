import { describe, it, expect } from 'vitest';
import { EntityNumberRule } from '@core/services/entity-number-rule';

const field: any = { name: 'seats', label: 'Seats', type: 'number', min: 1, max: 10 };
const code = (value: unknown) => EntityNumberRule.refusal(field, value)?.code ?? null;

describe('a number sent for a collection field', () => {
  it('passes a number, also written as text', () => {
    expect(code(3)).toBeNull();
    expect(code('10')).toBeNull();
  });

  it('is refused when it is not one, instead of being stored as the default', () => {
    expect(code('two')).toBe('notANumber');
    expect(code('12,50')).toBe('notANumber');
  });

  it('is held to the declared limits', () => {
    expect(code(0)).toBe('belowMin');
    expect(code(11)).toBe('aboveMax');
  });
});
