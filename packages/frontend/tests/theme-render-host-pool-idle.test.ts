import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeRenderHostPool } from '@/lib/ssr/host/theme-render-host-pool';

/** A Node world that only answers what a native site's renderer could not must not stay resident for ever. */
class FakeHost {
  retired = false;
  readonly isAlive = true;
  async render() { return null; }
  retire() { this.retired = true; }
  stop() {}
}

describe('ThemeRenderHostPool idle fallback worlds', () => {
  const started: FakeHost[] = [];
  const pool = ThemeRenderHostPool as any;
  const minutes = (n: number) => n * 60_000;

  beforeEach(() => {
    vi.useFakeTimers();
    pool.hosts = new Map(); pool.recency = []; pool.siteSignatures = new Map(); pool.births = new Map(); pool.born = 0; pool.builds = new Map(); pool.wanted = new Map(); pool.idle = new Map();
    started.length = 0;
    vi.spyOn(pool, 'start').mockImplementation(async () => { const host = new FakeHost(); started.push(host); return host; });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  const render = (siteId: string, retireWhenIdle: boolean, signature = 'v1') => ThemeRenderHostPool.render({
    generation: { signature } as any, settings: { generationCap: 5 } as any, frontendDir: '', boot: {} as any, request: {} as any, siteId, retireWhenIdle,
  });

  it('retires a fallback world after ten minutes without a page', async () => {
    await render('shop', true);
    await vi.advanceTimersByTimeAsync(minutes(9));
    expect(started[0].retired).toBe(false);
    await vi.advanceTimersByTimeAsync(minutes(1));
    expect(started[0].retired).toBe(true);
  });

  it('starts the ten minutes again with every page it renders', async () => {
    await render('shop', true);
    await vi.advanceTimersByTimeAsync(minutes(8));
    await render('shop', true);
    await vi.advanceTimersByTimeAsync(minutes(8));
    expect(started[0].retired).toBe(false);
    await vi.advanceTimersByTimeAsync(minutes(2));
    expect(started[0].retired).toBe(true);
  });

  it('starts a new world for the next page after it was retired', async () => {
    await render('shop', true);
    await vi.advanceTimersByTimeAsync(minutes(10));
    await render('shop', true);
    expect(started).toHaveLength(2);
    expect(started[1].retired).toBe(false);
  });

  it('keeps the world of a site that is not native', async () => {
    await render('shop', false);
    await vi.advanceTimersByTimeAsync(minutes(60));
    expect(started[0].retired).toBe(false);
  });
});
