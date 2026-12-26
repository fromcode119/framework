import { ApiWorkers, PlatformWorkGate, PluginManager } from '@fromcode119/core';
import { PluginBatchUpdateOperation } from '@api/services/plugin-batch-update-operation';
import { PluginMarketplaceInstallOperation } from '@api/services/plugin-marketplace-install-operation';
import { PluginUpdateQueue } from '@api/services/plugin-update-queue';

/**
 * Carries out the plugin updates that waited for the platform's own update, one at a time, once it ended —
 * however it ended: a version undone or held back leaves the plugins to be updated all the same, and
 * those that need the newer platform are held by the install itself. Runs in the first api worker only.
 */
export class PluginUpdateQueueRunner {
  /** How soon after the platform's update the plugins follow. */
  static readonly INTERVAL_MS = 5 * 1000;
  /** An install may restart the api a few seconds after it ends; the next one waits that out instead of being cut off by it. */
  private static readonly SETTLE_MS = 10 * 1000;

  private static instance: PluginUpdateQueueRunner | null = null;

  /** The one runner of this api process — the boot sequence starts and stops it. */
  static for(manager: Pick<PluginManager, 'updateAllFromMarketplace' | 'installOrUpdateFromMarketplace'>, db: any, logger: { info(message: string): void; error(message: string, error?: unknown): void }): PluginUpdateQueueRunner {
    PluginUpdateQueueRunner.instance ??= new PluginUpdateQueueRunner(manager, db, logger);
    return PluginUpdateQueueRunner.instance;
  }

  private timer: ReturnType<typeof setInterval> | null = null;
  private checking = false;
  private installingAt = 0;
  private readonly queue: PluginUpdateQueue;

  constructor(
    private readonly manager: Pick<PluginManager, 'updateAllFromMarketplace' | 'installOrUpdateFromMarketplace'>,
    db: any,
    private readonly logger: { info(message: string): void; error(message: string, error?: unknown): void },
  ) {
    this.queue = new PluginUpdateQueue(db);
  }

  start(): void {
    if (!ApiWorkers.isFirstWorker()) return;
    this.timer = setInterval(() => { void this.check(); }, PluginUpdateQueueRunner.INTERVAL_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Starts the next request when its turn has come. Never throws: a timer must not take the api down. */
  async check(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    try {
      if (await this.queue.isEmpty() || await PlatformWorkGate.platformUpdating()) return;
      if (await PlatformWorkGate.pluginsInstalling()) this.installingAt = Date.now();
      if (Date.now() - this.installingAt < PluginUpdateQueueRunner.SETTLE_MS) return;
      const request = await this.queue.take();
      if (!request) return;
      this.installingAt = Date.now();
      this.logger.info(`Plugin update asked for during the platform's update starts now: ${request.slug}`);
      if (request.slug === PluginUpdateQueue.ALL) {
        // The operation carries a failure to the console.
        PluginBatchUpdateOperation.start(this.manager, 'queued plugin update', request.id).outcome.catch(() => undefined);
      } else {
        PluginMarketplaceInstallOperation.start(this.manager, request.slug, request.version, request.id);
      }
      await this.queue.remove(request.id);
    } catch (error) {
      this.logger.error('The queued plugin updates could not be started', error);
    } finally {
      this.checking = false;
    }
  }
}
