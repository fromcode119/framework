import fs from 'fs';
import path from 'path';
import { setFlagsFromString } from 'v8';
import { runInNewContext } from 'vm';
import { IMemoryReleaseAddon } from '@core/plugin/host/memory/interfaces/memory-release-addon.interface';

/**
 * Gives back what this process holds and does not use: V8's garbage, then what the C allocator keeps free
 * (`native/memory-release`, built into the image).
 *
 * The collection is V8's "last resort" one. An ordinary full collection empties the space new objects are
 * made in but keeps it, up to twice `--max-semi-space-size`: a process that had been busy held 27 MB of it,
 * empty, until it ended. The last-resort one gives that back as well, and code not used lately.
 *
 * Where the addon is not there — a developer's macOS, a build without it — only the collection runs.
 */
export class PluginGuestFreeMemory {
  private static readonly COLLECTION = { type: 'major', execution: 'sync', flavor: 'last-resort' } as const;

  private collect: ((options: typeof PluginGuestFreeMemory.COLLECTION) => void) | null = null;
  private loaded: IMemoryReleaseAddon | null | undefined;

  constructor(private readonly addonPath: string = PluginGuestFreeMemory.addonPath()) {}

  /** `dist/native/memory-release.node`, beside core's built output. */
  static addonPath(): string {
    return path.join(__dirname, '..', '..', '..', 'native', 'memory-release.node');
  }

  release(): void {
    this.collector()(PluginGuestFreeMemory.COLLECTION);
    this.addon()?.release?.();
  }

  /** Starts moving everything this process holds to swap; `settle`, seconds later, is what frees it. False: cannot. */
  setAside(): boolean {
    const addon = this.addon();
    if (!addon?.setAside) return false;
    addon.setAside();
    return true;
  }

  settle(): void {
    this.addon()?.settle?.();
  }

  bringBack(): void {
    this.addon()?.bringBack?.();
  }

  /** V8's own `gc`, taken from a context of its own: plugin code never gets a global it could call. */
  private collector(): (options: typeof PluginGuestFreeMemory.COLLECTION) => void {
    if (!this.collect) {
      setFlagsFromString('--expose-gc');
      this.collect = runInNewContext('gc') as (options: typeof PluginGuestFreeMemory.COLLECTION) => void;
      setFlagsFromString('--no-expose-gc');
    }
    return this.collect;
  }

  private addon(): IMemoryReleaseAddon | null {
    if (this.loaded === undefined) this.loaded = this.load();
    return this.loaded;
  }

  private load(): IMemoryReleaseAddon | null {
    if (!fs.existsSync(this.addonPath)) return null;
    try {
      const addon = { exports: {} as IMemoryReleaseAddon };
      process.dlopen(addon, this.addonPath);
      return addon.exports;
    } catch (error) {
      console.warn(`plugin-guest: ${path.basename(this.addonPath)} did not load (${error instanceof Error ? error.message : String(error)}); free native memory stays with this process`);
      return null;
    }
  }
}
