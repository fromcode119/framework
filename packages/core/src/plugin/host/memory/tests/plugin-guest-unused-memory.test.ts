import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PluginGuestUnusedMemory } from '@core/plugin/host/memory/plugin-guest-unused-memory';

describe('PluginGuestUnusedMemory', () => {
  const MB = 1024 * 1024;
  const memory = { release: vi.fn(), setAside: vi.fn(() => true), settle: vi.fn(), bringBack: vi.fn() };
  const rehearse = vi.fn(async () => undefined);
  let processor = 0;
  let resident = 30 * MB;
  let unused: PluginGuestUnusedMemory;
  const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    memory.setAside.mockReturnValue(true);
    processor = 0;
    resident = 30 * MB;
    unused = new PluginGuestUnusedMemory(memory, rehearse, () => processor, () => resident);
    unused.start();
  });
  afterEach(() => vi.useRealTimers());

  it('sets a never used plugin aside once, settles it and rehearses a request', async () => {
    await pass(PluginGuestUnusedMemory.NEVER_USED_MS - 1);
    expect(memory.setAside).not.toHaveBeenCalled();
    await pass(PluginGuestUnusedMemory.CHECK_MS);
    expect(memory.setAside).toHaveBeenCalledTimes(1);
    expect(memory.settle).not.toHaveBeenCalled();
    await pass(PluginGuestUnusedMemory.CHECK_MS);
    expect(memory.settle).toHaveBeenCalledTimes(1);
    expect(rehearse).toHaveBeenCalledTimes(1);
    await pass(3 * PluginGuestUnusedMemory.NEVER_USED_MS);
    expect(memory.setAside).toHaveBeenCalledTimes(1);
  });

  it('brings everything back on use, and then leaves the plugin alone for hours', async () => {
    await pass(PluginGuestUnusedMemory.NEVER_USED_MS + 2 * PluginGuestUnusedMemory.CHECK_MS);
    unused.used();
    unused.used();
    expect(memory.bringBack).toHaveBeenCalledTimes(1);
    await pass(PluginGuestUnusedMemory.UNUSED_MS - PluginGuestUnusedMemory.CHECK_MS);
    expect(memory.setAside).toHaveBeenCalledTimes(1);
    await pass(2 * PluginGuestUnusedMemory.CHECK_MS);
    expect(memory.setAside).toHaveBeenCalledTimes(2);
  });

  it('never sets aside a plugin that takes part in the pages of a site', async () => {
    await pass(PluginGuestUnusedMemory.STARTING_MS - 1);
    unused.used();
    await pass(PluginGuestUnusedMemory.STARTING_MS);
    unused.used();
    await pass(4 * PluginGuestUnusedMemory.UNUSED_MS);
    expect(memory.setAside).not.toHaveBeenCalled();
  });

  it('does not settle a plugin that was used while its memory was being written', async () => {
    await pass(PluginGuestUnusedMemory.NEVER_USED_MS);
    unused.used();
    expect(memory.bringBack).toHaveBeenCalledTimes(1);
    await pass(5 * PluginGuestUnusedMemory.CHECK_MS);
    expect(memory.settle).not.toHaveBeenCalled();
  });

  it('never sets aside while the process is working', async () => {
    for (let passed = 0; passed < 2 * PluginGuestUnusedMemory.NEVER_USED_MS; passed += PluginGuestUnusedMemory.CHECK_MS) {
      processor += PluginGuestUnusedMemory.QUIET_MS;
      await pass(PluginGuestUnusedMemory.CHECK_MS);
    }
    expect(memory.setAside).not.toHaveBeenCalled();
  });

  it('goes again when its own scheduled work brought much back', async () => {
    await pass(PluginGuestUnusedMemory.NEVER_USED_MS + 2 * PluginGuestUnusedMemory.CHECK_MS);
    resident += PluginGuestUnusedMemory.GROWN_BYTES;
    await pass(PluginGuestUnusedMemory.NEVER_USED_MS);
    expect(memory.setAside).toHaveBeenCalledTimes(2);
  });

  it('settles nothing where the memory cannot be set aside', async () => {
    memory.setAside.mockReturnValue(false);
    await pass(PluginGuestUnusedMemory.NEVER_USED_MS + 5 * PluginGuestUnusedMemory.CHECK_MS);
    expect(memory.settle).not.toHaveBeenCalled();
    expect(rehearse).not.toHaveBeenCalled();
  });
});
