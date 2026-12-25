import { RequestContextUtils } from '@fromcode119/core';
import { SharedLookup } from '@auth/shared-lookup';

describe('SharedLookup', () => {
  afterEach(() => vi.restoreAllMocks());
  const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), 5); });

  it('asks once for the requests that arrive together', async () => {
    const read = vi.fn(() => later(true));
    const lookup = new SharedLookup<boolean>();
    expect(await Promise.all([lookup.ask(['s1'], read), lookup.ask(['s1'], read), lookup.ask(['s1'], read)])).toEqual([true, true, true]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('remembers nothing: a session ended since is refused by the next request', async () => {
    let stands = true;
    const lookup = new SharedLookup<boolean>();
    expect(await lookup.ask(['s1'], () => later(stands))).toBe(true);
    stands = false;
    expect(await lookup.ask(['s1'], () => later(stands))).toBe(false);
  });

  it('never answers one session, account or site with the answer of another', async () => {
    const lookup = new SharedLookup<string>();
    const site = vi.spyOn(RequestContextUtils, 'getTenantId');
    site.mockReturnValue('site-a' as any);
    const first = lookup.ask(['1', 'x'], () => later('a:1'));
    const other = lookup.ask(['2', 'x'], () => later('a:2'));
    site.mockReturnValue('site-b' as any);
    const elsewhere = lookup.ask(['1', 'x'], () => later('b:1'));
    expect(await Promise.all([first, other, elsewhere])).toEqual(['a:1', 'a:2', 'b:1']);
  });

  it('keeps no failure', async () => {
    const lookup = new SharedLookup<boolean>();
    const failing = () => Promise.reject(new Error('down'));
    const waited = await Promise.allSettled([lookup.ask(['s1'], failing), lookup.ask(['s1'], failing)]);
    expect(waited.map((one) => one.status)).toEqual(['rejected', 'rejected']);
    expect(await lookup.ask(['s1'], () => later(true))).toBe(true);
  });
});
