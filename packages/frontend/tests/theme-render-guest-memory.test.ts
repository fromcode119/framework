import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let used = 0;
vi.mock('node:v8', () => ({ getHeapStatistics: () => ({ used_heap_size: used }) }));

import { ThemeRenderGuestMemory } from '@/lib/ssr/host/theme-render-guest-memory';

const MB = 1024 * 1024;

describe('ThemeRenderGuestMemory', () => {
  const gc = vi.fn(() => { used = 30 * MB; });

  beforeEach(() => {
    vi.useFakeTimers();
    used = 30 * MB;
    gc.mockClear();
    (globalThis as any).gc = gc;
  });
  afterEach(() => { vi.useRealTimers(); delete (globalThis as any).gc; });

  it('collects once after the world is built, so live is the world itself', () => {
    new ThemeRenderGuestMemory().afterBoot();
    expect(gc).toHaveBeenCalledTimes(1);
  });

  it('leaves a small amount of garbage alone while renders keep coming', () => {
    const memory = new ThemeRenderGuestMemory();
    memory.afterBoot();
    gc.mockClear();
    used = 35 * MB;
    memory.afterRender();
    vi.advanceTimersByTime(0);
    expect(gc).not.toHaveBeenCalled();
  });

  it('collects as soon as the heap grew past the garbage limit', () => {
    const memory = new ThemeRenderGuestMemory();
    memory.afterBoot();
    gc.mockClear();
    used = 50 * MB;
    memory.afterRender();
    vi.advanceTimersByTime(0);
    expect(gc).toHaveBeenCalledTimes(1);
  });

  it('collects once the host has been quiet', () => {
    const memory = new ThemeRenderGuestMemory();
    memory.afterBoot();
    gc.mockClear();
    used = 35 * MB;
    memory.afterRender();
    vi.advanceTimersByTime(2000);
    expect(gc).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the process was not started with --expose-gc', () => {
    delete (globalThis as any).gc;
    const memory = new ThemeRenderGuestMemory();
    expect(() => { memory.afterBoot(); memory.afterRender(); vi.advanceTimersByTime(5000); }).not.toThrow();
  });
});
