import { describe, expect, it } from 'vitest';
import { getHeapSpaceStatistics } from 'v8';
import { PluginGuestFreeMemory } from '@core/plugin/host/memory/plugin-guest-free-memory';

describe('PluginGuestFreeMemory', () => {
  const MB = 1024 * 1024;
  const youngSpace = () => getHeapSpaceStatistics().find((space) => space.space_name === 'new_space')?.physical_space_size ?? 0;

  it('gives back the empty space new objects are made in, which an ordinary collection keeps', () => {
    let kept: unknown[] = [];
    for (let i = 0; i < 2_000_000; i += 1) {
      kept.push({ i, name: `object ${i}` });
      if (kept.length > 60_000) kept = [];
    }
    kept = [];
    expect(youngSpace()).toBeGreaterThan(4 * MB);
    new PluginGuestFreeMemory('/nowhere/memory-release.node').release();
    expect(youngSpace()).toBeLessThan(3 * MB);
  });
});
