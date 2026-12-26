import { Logger } from '@fromcode119/core';
import { PluginGuestFreeMemory, PluginGuestIdleMemory } from '@fromcode119/core/process';

/**
 * The api gives back the memory it no longer uses, as every plugin's process does.
 *
 * Starting up, installing an extension or one heavy report left it for good at the size of that minute. It answers
 * every site and is never as still as a plugin, so its quiet moment allows more work; and releasing holds up
 * whatever arrives meanwhile, so only real growth is worth it. Each time is logged with what it took and gave back.
 */
export class ApiIdleMemory {
  /** Of the ten seconds between two checks: a fifth of a core. */
  static readonly QUIET_MS = 2_000;
  static readonly GROWN_BYTES = 64 * 1024 * 1024;
  /** Each holds up every request for about a quarter of a second, so never two close together. */
  static readonly BETWEEN_MS = 120_000;

  private readonly logger = new Logger({ namespace: 'api-memory' });

  constructor(private readonly memory: Pick<PluginGuestFreeMemory, 'release'> = new PluginGuestFreeMemory()) {}

  start(): void {
    new PluginGuestIdleMemory(this, undefined, undefined, { quietMs: ApiIdleMemory.QUIET_MS, workMs: Infinity, grownBytes: ApiIdleMemory.GROWN_BYTES, betweenMs: ApiIdleMemory.BETWEEN_MS }).start();
  }

  release(): void {
    const before = process.memoryUsage.rss();
    const started = performance.now();
    this.memory.release();
    const after = process.memoryUsage();
    this.logger.info(`Gave back memory in ${Math.round(performance.now() - started)} ms: ${ApiIdleMemory.megabytes(before)} MB before, ${ApiIdleMemory.megabytes(after.rss)} MB after, ${ApiIdleMemory.megabytes(after.heapUsed)} MB of it objects in use.`);
  }

  private static megabytes(bytes: number): number {
    return Math.round(bytes / (1024 * 1024));
  }
}
