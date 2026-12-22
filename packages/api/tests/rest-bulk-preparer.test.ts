import { describe, it, expect, vi } from 'vitest';
import { RestBulkPreparer } from '@api/controllers/rest/rest-bulk-preparer';

const collection: any = { slug: 'x', fields: [{ name: 'seats', type: 'number', min: 1 }, { name: 'note', type: 'text' }] };

function setup() {
  const runtime: any = {
    fieldGuard: { enforceReadOnlyFieldConstraints: vi.fn(), assertPermalinkNotReserved: vi.fn() },
    callUpdateHook: vi.fn(async (_c: unknown, _p: unknown, data: unknown) => data),
    callCollectionHook: vi.fn(),
  };
  return { runtime, preparer: new RestBulkPreparer(runtime) };
}

describe('one record of a group edit', () => {
  it('is checked and told to the hooks with its stored row', async () => {
    const { runtime, preparer } = setup();
    const stored = { id: 7, seats: 2 };
    await expect(preparer.update(collection, { note: 'a' }, stored, {}, { fields: new Set() })).resolves.toEqual({ note: 'a' });
    expect(runtime.callUpdateHook).toHaveBeenCalledTimes(2);
    expect(runtime.callUpdateHook.mock.calls[0][3]).toBe(stored);
  });

  it('is refused for the same values a single edit refuses', async () => {
    const { runtime, preparer } = setup();
    await expect(preparer.update(collection, { seats: 0 }, { id: 7, seats: 2 }, {}, { fields: new Set() })).rejects.toMatchObject({ statusCode: 400 });
    expect(runtime.callUpdateHook).not.toHaveBeenCalled();
  });
});
