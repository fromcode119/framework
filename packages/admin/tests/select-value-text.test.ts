import { describe, it, expect } from 'vitest';
import { ReadOnlyFieldValue } from '@/components/collection/view/read-only-field-value.client';

describe('a select is read by its option labels', () => {
  const options = [{ label: 'Take a return', value: 'refund' }, { label: 'Take cash out', value: 'cashOut' }];

  it('names one choice by its label', () => {
    expect(ReadOnlyFieldValue.describe({ type: 'select', options }, 'refund')).toBe('Take a return');
  });

  it('names each of several choices, however they were stored', () => {
    const field = { type: 'select', hasMany: true, options };
    expect(ReadOnlyFieldValue.describe(field, 'refund,cashOut')).toBe('Take a return, Take cash out');
    expect(ReadOnlyFieldValue.describe(field, '["refund","cashOut"]')).toBe('Take a return, Take cash out');
    expect(ReadOnlyFieldValue.describe({ ...field, hasMany: false, admin: { multiple: true } }, ['cashOut'])).toBe('Take cash out');
    expect(ReadOnlyFieldValue.describe(field, '')).toBe('');
  });

  it('shows a stored choice that is no longer an option as it was stored', () => {
    expect(ReadOnlyFieldValue.describe({ type: 'select', hasMany: true, options }, 'refund,gone')).toBe('Take a return, gone');
  });
});
