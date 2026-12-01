import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@fromcode119/core';
import { AuthControllerTokenSupport } from '@api/controllers/auth/auth-controller-token-support';

/** Rows as the raw session read returns them: the database's own column names. */
const row = (id: string, tokenId: string, circle: string | null = null) => ({ id, token_id: tokenId, user_id: 5, circle_session_id: circle });

const revoke = async (rows: Array<Record<string, unknown>>, currentJti: string) => {
  const revoked: string[] = [];
  const detached: string[] = [];
  const ended: Array<[string, string]> = [];
  const db = {
    find: async () => rows,
    update: async (_table: string, where: { id: string }, patch: Record<string, unknown>) => { (patch.isRevoked ? revoked : detached).push(where.id); },
    delete: async (table: string, where: { id: string }) => { ended.push([table, where.id]); },
  };
  await (AuthControllerTokenSupport.prototype as any).revokeOtherSessionsForUser.call({ db }, 5, currentJti);
  return { revoked, detached, ended };
};

describe('revoking the other sessions', () => {
  it('keeps the one asking', async () => {
    expect((await revoke([row('1', 'mine'), row('2', 'phone')], 'mine')).revoked).toEqual(['2']);
  });

  it('ends the circle sign-in too, sibling sites included, and takes the one asking out of it first', async () => {
    const rows = [row('1', 'mine', 'here'), row('2', 'sibling', 'here'), row('3', 'phone', 'elsewhere')];
    const result = await revoke(rows, 'mine');

    expect(result.detached).toEqual(['1']);
    expect(result.ended).toEqual([[SystemConstants.TABLE.CIRCLE_SESSIONS, 'here']]);
    expect(result.revoked).toEqual(['2', '3']);
  });
});
