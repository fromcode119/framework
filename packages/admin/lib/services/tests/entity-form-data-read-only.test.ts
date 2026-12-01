import { describe, expect, it } from 'vitest';
import { EntityFormDataService } from '@/lib/services/entity-form-data-service';

/**
 * A read-only field the operator never touched must go back as the record holds it. Typing it (an empty
 * stored boolean became `false`, an empty list `[]`) made the server read a change and refuse the whole
 * save with "Unlock confirmation is required to change read-only fields".
 */
describe('EntityFormDataService — read-only fields', () => {
  const collection: any = {
    slug: 'posts',
    fields: [
      { name: 'title', type: 'text' },
      { name: 'featured', type: 'boolean' },
      { name: 'stored', type: 'boolean', admin: { readOnly: true } },
      { name: 'tags', type: 'array', admin: { readOnly: true } },
      { name: 'count', type: 'number', admin: { readOnly: true } },
    ],
  };
  const service = new EntityFormDataService();
  const loaded = () => service.normalizeLoadedRecord(collection, { title: 'A', featured: null, stored: null, tags: null, count: null });

  it('sends an untouched empty read-only field back empty', () => {
    const payload = service.normalizeSubmitPayload(collection, { ...loaded(), title: 'B' });

    expect(payload).toMatchObject({ title: 'B', stored: null, tags: null, count: null });
  });

  it('still types the fields the operator can edit', () => {
    expect(service.normalizeSubmitPayload(collection, loaded()).featured).toBe(false);
  });

  it('shows a stored read-only boolean as a boolean', () => {
    expect(service.normalizeLoadedRecord(collection, { stored: 'true' }).stored).toBe(true);
  });

  it('types a read-only field the operator unlocked and edited', () => {
    const payload = service.normalizeSubmitPayload(collection, { count: '4', _readOnlyOverride: { fields: ['count'], grant: 'g' } });

    expect(payload.count).toBe(4);
  });

  it('types read-only values on a new record', () => {
    expect(service.normalizeSubmitPayload(collection, { count: '4' }, { isNew: true }).count).toBe(4);
  });
});
