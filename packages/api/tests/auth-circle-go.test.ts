import { describe, expect, it } from 'vitest';
import { AuthControllerCircleSignIn } from '@api/controllers/auth/auth-controller-circle-sign-in';

/** `go` on the sign-in site, for a browser the circle knows, on a site that accepts it or not. */
const destination = async (accepted: boolean, returnTo: string): Promise<string> => {
  let sentTo = '';
  const self = Object.assign(Object.create(AuthControllerCircleSignIn.prototype), {
    returnPath: () => returnTo,
    circleSignIn: async () => ({ isHub: true }),
    markSeen: () => undefined,
    localSession: async () => null,
    dropEndedSession: () => undefined,
    readTrustedCookie: () => 'cookie',
    signInFromCircle: async () => accepted,
    backTo: (_req: unknown, _res: unknown, path: string) => { sentTo = path; },
  });
  Object.defineProperty(self, 'circleSessions', { value: { findByToken: async () => ({ id: 's' }) } });
  await self.circleGo({}, { setHeader: () => undefined });
  return sentTo;
};

describe('a recognised visitor on the sign-in site', () => {
  it('moves on from the sign-in page once signed in', async () => {
    expect(await destination(true, '/login?next=%2Fcart')).toBe('/cart');
  });

  it('stays on the sign-in page when this site does not accept them, rather than going round in a loop', async () => {
    expect(await destination(false, '/login')).toBe('/login');
  });
});
