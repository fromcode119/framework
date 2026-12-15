import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PluginGuestFreeMemory } from '@core/plugin/host/memory/plugin-guest-free-memory';
import { PluginGuestIdleMemory } from '@core/plugin/host/memory/plugin-guest-idle-memory';

describe('PluginGuestIdleMemory', () => {
  const release = vi.fn();
  let processor = 0;
  const pass = (processorMs: number) => { processor += processorMs; vi.advanceTimersByTime(PluginGuestIdleMemory.CHECK_MS); };

  beforeEach(() => {
    vi.useFakeTimers();
    release.mockReset();
    processor = 2_000;
    new PluginGuestIdleMemory({ release }, () => processor).start();
  });
  afterEach(() => vi.useRealTimers());

  it('releases in the first quiet moment after starting, and not again while nothing happens', () => {
    pass(1_500);
    expect(release).not.toHaveBeenCalled();
    pass(10);
    expect(release).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 20; i += 1) pass(10);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('never releases while the process is busy, and once it is quiet again', () => {
    pass(0);
    release.mockReset();
    for (let i = 0; i < 5; i += 1) pass(4_000);
    expect(release).not.toHaveBeenCalled();
    pass(20);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('counts the work of a process that is never busy and never still', () => {
    pass(0);
    release.mockReset();
    for (let i = 0; i < 29; i += 1) pass(100);
    expect(release).not.toHaveBeenCalled();
    pass(100);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('does not count the time releasing takes as work', () => {
    release.mockImplementation(() => { processor += 5_000; });
    for (let i = 0; i < 10; i += 1) pass(0);
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe('PluginGuestFreeMemory', () => {
  it('works without the addon, and leaves plugin code no gc to call', () => {
    expect(() => new PluginGuestFreeMemory('/nowhere/memory-release.node').release()).not.toThrow();
    expect((globalThis as { gc?: unknown }).gc).toBeUndefined();
  });
});
