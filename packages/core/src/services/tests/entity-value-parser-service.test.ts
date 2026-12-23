import { describe, expect, it } from 'vitest';
import { EntityValueParserService } from '@core/services/entity-value-parser-service';
import { ICollection } from '@core/collections/interfaces/collection.interface';
import { EntityParseMode } from '@core/enums/entity-parse-mode.enum';

describe('EntityValueParserService', () => {
  const collection: ICollection = {
    slug: 'test_records',
    fields: [
      { name: 'title', type: 'text', required: true },
      { name: 'count', type: 'number', defaultValue: 1 },
      { name: 'enabled', type: 'checkbox', defaultValue: true },
      { name: 'tags', type: 'array' },
      { name: 'owner', type: 'relationship', relationTo: 'users' },
    ],
    inputAliases: [
      { field: 'title', from: ['name', 'payload.title'] },
      { field: 'owner', from: ['userId'] },
    ],
  };

  it('parses entity fields from aliases and field metadata', () => {
    const parsed = new EntityValueParserService().parseCollectionInput(collection, {
      name: ' Example ',
      count: '4',
      enabled: 'false',
      tags: 'one,two',
      userId: { id: 7 },
      ignored: 'value',
    }, { mode: EntityParseMode.CREATE });

    expect(parsed.errors).toEqual([]);
    expect(parsed.data).toEqual({
      title: 'Example',
      count: 4,
      enabled: false,
      tags: ['one', 'two'],
      owner: 7,
    });
  });

  it('reports required fields on create', () => {
    const parsed = new EntityValueParserService().parseCollectionInput(collection, {}, { mode: EntityParseMode.CREATE });

    expect(parsed.errors).toEqual([{ field: 'title', code: 'required', message: 'Field "title" is required' }]);
    expect(parsed.data.count).toBe(1);
    expect(parsed.data.enabled).toBe(true);
  });

  it('keeps update payloads partial', () => {
    const parsed = new EntityValueParserService().parseCollectionInput(collection, {
      enabled: '0',
    }, { mode: EntityParseMode.UPDATE });

    expect(parsed.errors).toEqual([]);
    expect(parsed.data).toEqual({ enabled: false });
  });

  describe('a field required only while its condition is met', () => {
    const discounts: ICollection = {
      slug: 'discounts',
      fields: [
        { name: 'type', type: 'select', defaultValue: 'percentage' },
        { name: 'percent', type: 'number', required: true, admin: { condition: { field: 'type', operator: 'equals', value: 'percentage' } } },
      ],
    } as any;
    const refused = (input: Record<string, unknown>, options: any) =>
      new EntityValueParserService().parseCollectionInput(discounts, input, options).errors.map((error) => error.field);

    it('is demanded when shown, also for the type a new record starts with', () => {
      expect(refused({ type: 'percentage' }, { mode: EntityParseMode.CREATE })).toEqual(['percent']);
      expect(refused({}, { mode: EntityParseMode.CREATE })).toEqual(['percent']);
    });

    it('is not demanded when the form does not show it', () => {
      expect(refused({ type: 'gift' }, { mode: EntityParseMode.CREATE })).toEqual([]);
      expect(refused({ type: 'gift', percent: null }, { mode: EntityParseMode.CREATE })).toEqual([]);
    });

    it('is demanded by the change that makes it appear, and only by that one', () => {
      const gift = { type: 'gift', percent: null, name: 'A' };
      expect(refused({ type: 'percentage' }, { mode: EntityParseMode.UPDATE, storedRecord: gift })).toEqual(['percent']);
      expect(refused({ type: 'percentage', percent: 10 }, { mode: EntityParseMode.UPDATE, storedRecord: gift })).toEqual([]);
      expect(refused({ name: 'B' }, { mode: EntityParseMode.UPDATE, storedRecord: { type: 'percentage', percent: null } })).toEqual([]);
    });
  });
});
