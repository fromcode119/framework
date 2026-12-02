import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeRenderHostPool } from '@/lib/ssr/host/theme-render-host-pool';

/**
 * An extension update gives a site a new render-world signature. The world it left used to stay
 * resident until the generation cap pushed it out, so a few updates filled the storefront with
 * superseded processes at its memory limit.
 */
class FakeHost {
  retired = false;
  readonly isAlive = true;
  constructor(readonly signature: string) {}
  async render() { return null; }
  retire() { this.retired = true; }
  stop() {}
}

describe('ThemeRenderHostPool superseded worlds', () => {
  const started: FakeHost[] = [];
  const pool = ThemeRenderHostPool as any;

  beforeEach(() => {
    pool.hosts = new Map(); pool.recency = []; pool.siteSignatures = new Map(); pool.births = new Map(); pool.born = 0; pool.builds = new Map(); pool.wanted = new Map();
    started.length = 0;
    vi.spyOn(pool, 'start').mockImplementation(async (generation: any) => { const host = new FakeHost(generation.signature); started.push(host); return host; });
  });
  afterEach(() => vi.restoreAllMocks());

  const render = (siteId: string, signature: string, cap = 5) => ThemeRenderHostPool.render({
    generation: { signature } as any, settings: { generationCap: cap } as any, frontendDir: '', boot: {} as any, request: {} as any, siteId,
  });

  it('retires the world a site leaves once no site renders with it', async () => {
    await render('shop', 'v1');
    await render('shop', 'v2');
    expect(started.map((host) => [host.signature, host.retired])).toEqual([['v1', true], ['v2', false]]);
  });

  it('keeps a world another site still renders with', async () => {
    await render('a', 'v1');
    await render('b', 'v1');
    await render('a', 'v2');
    expect(started.find((host) => host.signature === 'v1')?.retired).toBe(false);
    await render('b', 'v2');
    expect(started.find((host) => host.signature === 'v1')?.retired).toBe(true);
  });

  it('never brings a superseded world back for a request still carrying the old config', async () => {
    await render('shop', 'v1');
    await render('shop', 'v2');
    await render('shop', 'v1');
    expect(started.map((host) => host.signature)).toEqual(['v1', 'v2']);
    expect(started[1].retired).toBe(false);
  });

  it('at the cap, an update retires its own old world instead of evicting another site', async () => {
    await render('a', 'a1', 2);
    await render('b', 'b1', 2);
    await render('a', 'a1', 2); // site a was served last, so b is the least recently used
    await render('a', 'a2', 2);
    const state = Object.fromEntries(started.map((host) => [host.signature, host.retired]));
    expect(state).toEqual({ a1: true, b1: false, a2: false });
    expect([...pool.hosts.keys()].sort()).toEqual(['a2', 'b1']);
  });
  it('a single-site install (no site id) retires the world an update replaced', async () => {
    // Standalone deployments carry no site id; the replaced world used to stay resident until the cap pushed it out.
    await render('', 'v1');
    await render('', 'v2');
    await render('', 'v3');
    expect(started.map((host) => [host.signature, host.retired])).toEqual([['v1', true], ['v2', true], ['v3', false]]);
    expect([...pool.hosts.keys()]).toEqual(['v3']);
  });

  it('a single-site install never brings a replaced world back for a request carrying the old config', async () => {
    await render('', 'v1');
    await render('', 'v2');
    await render('', 'v1');
    expect(started.map((host) => host.signature)).toEqual(['v1', 'v2']);
  });

  it('trims to a cap that was lowered, on the next render, without waiting for a new world to be built', async () => {
    await render('a', 'a1', 5);
    await render('b', 'b1', 5);
    await render('c', 'c1', 5);
    await render('c', 'c1', 2); // the operator lowered the cap; c1 already exists, nothing new is built
    expect([...pool.hosts.keys()].sort()).toEqual(['b1', 'c1']);
  });

  it('boots one world per site at a time and skips the ones a burst of releases overtook', async () => {
    // Three plugin releases in a row: v2 is requested while v1 still boots, v3 while v2 waits.
    let finishFirst!: () => void;
    const gate = new Promise<void>((resolve) => { finishFirst = resolve; });
    let running = 0;
    let peak = 0;
    vi.restoreAllMocks();
    vi.spyOn(pool, 'start').mockImplementation(async (generation: any) => {
      running += 1; peak = Math.max(peak, running);
      if (generation.signature === 'v1') await gate;
      const host = new FakeHost(generation.signature); started.push(host);
      running -= 1;
      return host;
    });
    const first = render('shop', 'v1');
    const second = render('shop', 'v2');
    const third = render('shop', 'v3');
    finishFirst();
    await Promise.all([first, second, third]);
    expect(started.map((host) => host.signature)).toEqual(['v1', 'v3']);
    expect(peak).toBe(1);
    expect(started[0].retired).toBe(true);
    expect([...pool.hosts.keys()]).toEqual(['v3']);
  });

  it('does not boot an older world once a newer one was requested', async () => {
    await render('shop', 'v1');
    const slow = render('shop', 'v3');
    const stale = await render('shop', 'v2');
    await slow;
    expect(stale).toBeNull();
    expect(started.map((host) => host.signature)).toEqual(['v1', 'v3']);
  });
});
