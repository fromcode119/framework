import { describe, expect, it } from 'vitest';
import { RequestScope } from '../src';

describe('RequestScope without a host memo', () => {
  it('runs a memoised function once per request and never shares it between requests', async () => {
    let calls = 0;
    const read = RequestScope.memo(async (locale: string) => { calls += 1; return locale; });
    await RequestScope.run(async () => { await Promise.all([read('bg'), read('bg')]); await read('en'); });
    expect(calls).toBe(2);
    await RequestScope.run(async () => { await read('bg'); });
    expect(calls).toBe(3);
  });

  it('outside a scope calls the function itself, or the host memo when one is given', async () => {
    let plain = 0;
    const read = RequestScope.memo(async () => { plain += 1; return plain; });
    await read(); await read();
    expect(plain).toBe(2);
    let hosted = 0;
    const viaHost = RequestScope.memo(async () => { hosted += 1; }, async () => { hosted += 10; });
    await viaHost();
    expect(hosted).toBe(10);
  });
});
