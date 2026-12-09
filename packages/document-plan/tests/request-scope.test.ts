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

  it('outside a scope calls the function itself until a host configures its memo, then that memo, made once', async () => {
    let plain = 0;
    const read = RequestScope.memo(async () => { plain += 1; return plain; });
    await read(); await read();
    expect(plain).toBe(2);
    let wrapped = 0;
    RequestScope.configureOutsideScope((fn) => { wrapped += 1; let first: unknown; let ran = false; return ((...args: unknown[]) => { if (!ran) { ran = true; first = (fn as (...a: unknown[]) => unknown)(...args); } return first; }) as typeof fn; });
    await read(); await read();
    expect(plain).toBe(3);
    expect(wrapped).toBe(1);
    await RequestScope.run(async () => { await read(); });
    expect(plain).toBe(4);
  });
});
