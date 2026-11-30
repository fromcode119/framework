import { describe, expect, it } from 'vitest';
import { ErasureBackfill } from '@core/plugin/services/people/replay/erasure-backfill';

const users = [
  { id: 5, email: 'erased-5-1700000000000@deleted.invalid', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-02-02T00:00:00Z' },
  { id: 6, email: 'erased-6-1700000000000@deleted.invalid', createdAt: '2026-01-03T00:00:00Z', updatedAt: '2026-02-04T00:00:00Z' },
  { id: 7, email: 'live@example.invalid', createdAt: '2026-01-01T00:00:00Z' },
];
const db = {
  withPlatformAdmin: async (fn: () => Promise<unknown>) => fn(),
  find: async () => users,
  findOne: async (_table: string, where: any) => (String(where.message).endsWith(' 5')
    ? { tenant_id: 'a', timestamp: '2026-02-01T10:00:00Z' } : null),
};

describe('ErasureBackfill', () => {
  it('records erased accounts from ids and dates only', async () => {
    const { records, unplaced } = await new ErasureBackfill(db).records({ 'platform:account': 'anonymise' }, new Set(), null);

    expect(records).toEqual([{
      id: 'backfill-5', erasedAt: '2026-02-01T10:00:00.000Z', tenantId: 'a', userId: '5',
      accountCreatedAt: '2026-01-01T00:00:00.000Z', persons: [], strategies: { 'platform:account': 'anonymise' }, signInLocked: true,
    }]);
    expect(unplaced).toEqual(['6']);
    expect(JSON.stringify(records)).not.toContain('@');
  });

  it('places an account with no log line on the named site, and skips ones already recorded', async () => {
    const { records } = await new ErasureBackfill(db).records({}, new Set(['5']), 'b');

    expect(records.map((record) => [record.userId, record.tenantId, record.signInLocked])).toEqual([['6', 'b', false]]);
  });
});
