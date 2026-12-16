import fs from 'fs';
import path from 'path';
import { setFlagsFromString } from 'v8';
import { runInNewContext } from 'vm';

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
  private trim: (() => boolean) | null | undefined;

  constructor(private readonly addonPath: string = PluginGuestFreeMemory.addonPath()) {}

  /** `dist/native/memory-release.node`, beside core's built output. */
  static addonPath(): string {
    return path.join(__dirname, '..', '..', '..', 'native', 'memory-release.node');
  }

  release(): void {
    this.collector()(PluginGuestFreeMemory.COLLECTION);
    this.trimmer()?.();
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

  private trimmer(): (() => boolean) | null {
    if (this.trim === undefined) this.trim = this.load();
    return this.trim;
  }

  private load(): (() => boolean) | null {
    if (!fs.existsSync(this.addonPath)) return null;
    try {
      const addon = { exports: {} as { release?: () => boolean } };
      process.dlopen(addon, this.addonPath);
      return addon.exports.release ?? null;
    } catch (error) {
      console.warn(`plugin-guest: ${path.basename(this.addonPath)} did not load (${error instanceof Error ? error.message : String(error)}); free native memory stays with this process`);
      return null;
    }
  }
}
