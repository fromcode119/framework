import { describe, it, expect } from 'vitest';
import { EntityValueParserService } from '@core/services/entity-value-parser-service';
import { EntityParseMode } from '@core/enums/entity-parse-mode.enum';

const collection: any = {
  slug: 'x',
  fields: [
    { name: 'rule', type: 'select', options: [{ label: 'A', value: 'standard' }, { label: 'B', value: 'reverseCharge' }] },
    { name: 'days', type: 'select', hasMany: true, admin: { multiple: true }, options: [{ label: 'Mon', value: 'mon' }, { label: 'Tue', value: 'tue' }] },
    { name: 'plan', type: 'select', options: [{ label: 'All', value: '' }], admin: { component: 'PlanField' } },
  ],
};
const codes = (input: Record<string, unknown>, storedRecord?: Record<string, unknown>) =>
  new EntityValueParserService().validateCollectionInput(collection, input, { mode: EntityParseMode.UPDATE, storedRecord }).map((one) => one.code);

describe('a value sent for a select field', () => {
  it('is taken when it is a declared option', () => {
    expect(codes({ rule: 'reverseCharge', days: ['mon', 'tue'] })).toEqual([]);
  });

  it('is refused when it is not one', () => {
    expect(codes({ rule: 'reverse_charge' })).toEqual(['notAnOption']);
    expect(codes({ days: ['mon', 'sun'] })).toEqual(['notAnOption']);
  });

  it('stays editable when the record already holds it', () => {
    expect(codes({ rule: 'legacy' }, { rule: 'legacy' })).toEqual([]);
    expect(codes({ rule: 'other' }, { rule: 'legacy' })).toEqual(['notAnOption']);
  });

  it('is not judged by a placeholder list whose choices come from a component', () => {
    expect(codes({ plan: 'gold' })).toEqual([]);
  });
});
