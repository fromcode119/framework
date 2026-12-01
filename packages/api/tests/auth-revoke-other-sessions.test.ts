import { describe, expect, it } from 'vitest';
import { AuthControllerTokenSupport } from '@api/controllers/auth/auth-controller-token-support';

/** Rows as the raw session read returns them: the database's own column names. */
const row = (id: string, tokenId: string, circle: string | null = null) => ({ id, token_id: tokenId, user_id: 5, circle_session_id: circle });

const revoked = async (rows: Array<Record<string, unknown>>, currentJti: string): Promise<string[]> => {
  const ids: string[] = [];
  const db = { find: async () => rows, update: async (_table: string, where: { id: string }) => { ids.push(where.id); } };
  await (AuthControllerTokenSupport.prototype as any).revokeOtherSessionsForUser.call({ db }, 5, currentJti);
  return ids;
};

describe('revoking the other sessions', () => {
  it('keeps the one asking', async () => {
    expect(await revoked([row('1', 'mine'), row('2', 'phone')], 'mine')).toEqual(['2']);
  });

  it('keeps the other sites of the same circle sign-in, and ends another circle sign-in', async () => {
    const rows = [row('1', 'mine', 'here'), row('2', 'sibling', 'here'), row('3', 'phone', 'elsewhere'), row('4', 'old')];

    expect(await revoked(rows, 'mine')).toEqual(['3', '4']);
  });
});
