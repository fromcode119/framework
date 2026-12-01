import { describe, expect, it } from 'vitest';
import { AuthControllerAccountDeletion } from '@api/controllers/auth/auth-controller-account-deletion';

const response = () => {
  const sent: { status: number; body: any } = { status: 200, body: null };
  const res: any = { status: (code: number) => { sent.status = code; return res; }, json: (body: unknown) => { sent.body = body; return res; } };
  return { res, sent };
};

/** The handler on a stand-in: only what it asks before erasing anything. */
const ask = async (user: Record<string, unknown>, body: Record<string, unknown>, sites: unknown[] = []) => {
  const { res, sent } = response();
  const self = Object.assign(Object.create(AuthControllerAccountDeletion.prototype), {
    parseUserId: () => 5,
    db: { findOne: async () => user, find: async () => [] },
    confirmPresence: async () => null,
    resolveEffectiveRoles: async () => ['customer'],
    sitesOfCircleAccount: async () => sites,
  });
  await self.deleteMyAccount({ user: { id: 5 }, body }, res);
  return sent;
};

describe('deleting your own account', () => {
  it('is refused for an account that runs the platform, before anything is erased', async () => {
    expect((await ask({ id: 5, is_platform_owner: true }, {})).status).toBe(409);
    expect((await ask({ id: 5, is_platform_admin: true }, {})).status).toBe(409);
  });

  it('refuses "every site" for an account no circle shares', async () => {
    expect((await ask({ id: 5 }, { everywhere: true }, [{ host: 'one.test', current: true }])).status).toBe(400);
  });
});
