import { getHeapStatistics } from 'node:v8';

/**
 * Gives a render host's garbage back. The host runs with a 1 MB young generation (see
 * `ThemeRenderHost`), so a page's temporary objects are promoted at once and wait in the old generation
 * until V8 happens to run a full collection — measured: a host whose live heap is 35 MB sat at 105 MB
 * after 300 renders and at 46 MB (its resident size, too) a few seconds after one forced collection.
 *
 * Two triggers, both after the answer has gone out so the page that caused them is not delayed:
 * the heap grew past `GARBAGE_LIMIT_BYTES` over what the last collection left, or the host has been
 * quiet for `IDLE_MS`. Needs `--expose-gc`, which `ThemeRenderHost` passes; without it this does nothing.
 */
export class ThemeRenderGuestMemory {
  private static readonly GARBAGE_LIMIT_BYTES = 12 * 1024 * 1024;
  private static readonly IDLE_MS = 1500;

  private liveBytes = 0;
  private idleTimer: NodeJS.Timeout | null = null;

  /** Call right after a render has been answered. */
  afterRender(): void {
    if (typeof globalThis.gc !== 'function') return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    setImmediate(() => {
      if (getHeapStatistics().used_heap_size - this.liveBytes > ThemeRenderGuestMemory.GARBAGE_LIMIT_BYTES) this.collect();
    });
    this.idleTimer = setTimeout(() => this.collect(), ThemeRenderGuestMemory.IDLE_MS);
    this.idleTimer.unref();
  }

  /** Right after the world is built, so the first measure of "live" is the world itself. */
  afterBoot(): void {
    this.collect();
  }

  private collect(): void {
    if (typeof globalThis.gc !== 'function') return;
    globalThis.gc();
    this.liveBytes = getHeapStatistics().used_heap_size;
  }
}
