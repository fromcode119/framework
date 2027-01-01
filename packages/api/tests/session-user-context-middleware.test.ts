import { describe, expect, it } from 'vitest';
import { RequestContextUtils } from '@fromcode119/core';
import { SessionUserContextMiddleware } from '@api/middlewares/session-user-context-middleware';

describe('SessionUserContextMiddleware', () => {
  const passes = { read: async (cookies: unknown) => (cookies as { pass?: string } | undefined)?.pass ?? '' };
  const run = (request: Record<string, unknown>, reader: typeof passes = passes) => RequestContextUtils.storage.run({} as any, async () => {
    let seen: { user?: string; pass?: string } = {};
    await new SessionUserContextMiddleware(reader).middleware()(request, {}, () => { seen = { user: RequestContextUtils.getSessionUserId(), pass: RequestContextUtils.getVisitorPass() }; });
    return seen;
  });

  it('records the signed-in account on the request context', async () => {
    expect((await run({ user: { id: 7 } })).user).toBe('7');
  });

  it('records nothing for an anonymous request', async () => {
    expect(await run({})).toEqual({});
    expect((await run({ user: { id: '  ' } })).user).toBeUndefined();
  });

  it('records the pass of a visitor who agreed to be counted, and serves the page when it cannot be checked', async () => {
    expect((await run({ cookies: { pass: 'abc' } })).pass).toBe('abc');
    expect(await run({ user: { id: 7 }, cookies: { pass: 'abc' } }, { read: async () => { throw new Error('no key'); } })).toEqual({ user: '7', pass: undefined });
  });

  it('calls on outside a request context', async () => {
    let called = false;
    await new SessionUserContextMiddleware(passes).middleware()({ user: { id: 7 } }, {}, () => { called = true; });
    expect(called).toBe(true);
  });
});
