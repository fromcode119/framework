import { describe, expect, it } from 'vitest';
import { AuthControllerSession } from '@api/controllers/auth/auth-controller-session';

/** Signing out of a console opened from the selling site ends the sign-in on that site as well. */
describe('signing out', () => {
  const signOut = async (openedBy: string | null) => {
    const revoked: string[] = [];
    const self = {
      db: {
        findOne: async () => ({ opened_by: openedBy }),
        update: async (_table: string, where: { tokenId: string }, patch: { isRevoked: boolean }) => { if (patch.isRevoked) revoked.push(where.tokenId); return true; },
      },
      manager: { writeLog: async () => undefined },
      clearAuthCookies: () => undefined,
    };
    await AuthControllerSession.prototype.logout.call(self as never, { user: { id: 7, email: 'a@x.test', jti: 'console' } }, { json: () => undefined } as never);
    return revoked;
  };

  it('ends the session the console was opened from', async () => {
    expect(await signOut('site')).toEqual(['console', 'site']);
  });

  it('ends only its own when it was signed into directly', async () => {
    expect(await signOut(null)).toEqual(['console']);
  });
});
