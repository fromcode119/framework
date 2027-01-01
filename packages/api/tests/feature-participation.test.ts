import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureAccess, RequestContextUtils, VisitorPass } from '@fromcode119/core';
import { FeatureParticipation } from '@api/services/features/feature-participation';

describe('a visitor who agrees to be counted', () => {
  const hasParts = vi.spyOn(FeatureAccess.prototype, 'hasParts');
  vi.spyOn(VisitorPass.prototype, 'issue').mockResolvedValue('signed');
  const answer = () => ({ cookie: vi.fn(), clearCookie: vi.fn() });
  const ask = (participation: FeatureParticipation, res: unknown, agreed: boolean, held?: string, ip = '203.0.113.7') =>
    RequestContextUtils.storage.run({ visitorPass: held } as never, () => participation.takePart({ ip, headers: {}, path: '/', get: () => undefined } as never, res as never, agreed));
  const create = () => new FeatureParticipation({ db: {} } as never);

  beforeEach(() => hasParts.mockResolvedValue(true));

  it('is given a pass only while something is shown to a part, and loses it with a no', async () => {
    const given = answer();
    expect(await ask(create(), given, true)).toBe(true);
    expect(given.cookie).toHaveBeenCalledWith(VisitorPass.COOKIE, 'signed', expect.objectContaining({ httpOnly: true }));
    const taken = answer();
    expect(await ask(create(), taken, false, 'held')).toBe(false);
    expect(taken.clearCookie).toHaveBeenCalled();
    hasParts.mockResolvedValue(false);
    const unused = answer();
    expect(await ask(create(), unused, true)).toBe(false);
    expect(unused.cookie).not.toHaveBeenCalled();
  });

  it('gives one address so many passes and no more, while others still get theirs', async () => {
    const participation = create();
    const res = answer();
    for (let i = 0; i < 100; i++) await ask(participation, res, true);
    expect(res.cookie.mock.calls.length).toBe(60);
    expect(await ask(participation, answer(), true, undefined, '203.0.113.8')).toBe(true);
    expect(await ask(participation, answer(), true, 'held')).toBe(true);
  });

  it('counts an IPv6 network as one, however many addresses it takes', async () => {
    const participation = create();
    const res = answer();
    for (let i = 1; i <= 100; i++) await ask(participation, res, true, undefined, `2a01:4f8:1:2::${i.toString(16)}`);
    expect(res.cookie.mock.calls.length).toBe(60);
  });
});
