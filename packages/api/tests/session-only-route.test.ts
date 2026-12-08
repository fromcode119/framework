import { describe, expect, it, vi } from 'vitest';
import { SessionOnlyRoute } from '@api/utils/session-only-route';

/** The consent page and the key management answer a person, never a key — however wide the key. */
describe('SessionOnlyRoute', () => {
  const run = (user: unknown) => {
    const res: any = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    const next = vi.fn();
    SessionOnlyRoute.guard({ user }, res, next);
    return { res, next };
  };

  it('refuses a request authenticated by a key, even an administrator\'s', () => {
    const { res, next } = run({ id: 1, roles: ['admin'], isApiKey: true });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('lets a signed-in person through to the role guard', () => {
    expect(run({ id: 1, roles: ['admin'] }).next).toHaveBeenCalledOnce();
  });
});
