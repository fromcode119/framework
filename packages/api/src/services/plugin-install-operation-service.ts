import crypto from 'crypto';
import { IPluginInstallProgress } from '@fromcode119/core';
import { IPluginInstallOperationState } from '@api/services/interfaces/plugin-install-operation-state.interface';

import { Logger, PlatformUpdatingError } from '@fromcode119/core';

export class PluginInstallOperationService {
  private static readonly logger = new Logger({ namespace: 'plugin-install' });
  private static readonly TTL_MS = 15 * 60 * 1000;
  /** A batch that has said nothing for this long belongs to an api that stopped in the middle of it. */
  private static readonly SILENT_AFTER_MS = 5 * 60 * 1000;
  private static readonly BATCH_KEY = 'plugin-install-operation:batch';
  private static instance: PluginInstallOperationService | null = null;

  private readonly operations = new Map<string, IPluginInstallOperationState>();
  /**
   * With several api workers, the admin's progress poll can reach a worker that is not running the
   * operation. Each change is copied here, where every worker can read it.
   */
  private shared: { get(key: string): Promise<any>; set(key: string, value: unknown, ttlSeconds?: number): Promise<void> } | null = null;

  useSharedStore(store: { get(key: string): Promise<any>; set(key: string, value: unknown, ttlSeconds?: number): Promise<void> }): void {
    this.shared = store;
  }

  static getInstance(): PluginInstallOperationService {
    if (!this.instance) {
      this.instance = new PluginInstallOperationService();
    }

    return this.instance;
  }

  start(
    pluginSlug: string,
    kind: string,
    execute: (reportProgress: (progress: IPluginInstallProgress) => void) => Promise<void>,
    /** The id a queued request was given, so whoever follows it goes on following the same operation. */
    id: string = crypto.randomUUID(),
  ): IPluginInstallOperationState {
    this.pruneExpired();

    const operation: IPluginInstallOperationState = {
      id,
      pluginSlug,
      kind,
      status: 'running',
      phase: 'queued',
      message: `Starting ${kind} for "${pluginSlug}"...`,
      messageKey: 'queued',
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      dependencySlugs: [],
      migrationNames: [],
    };

    this.operations.set(operation.id, operation);
    this.share(operation);

    Promise.resolve()
      .then(() => execute(this.reportProgress.bind(this, operation.id)))
      .then(() => this.complete(operation.id))
      .catch((error) => this.fail(operation.id, error));

    return operation;
  }

  /** This worker's own record, else the copy another worker shared. */
  async get(operationId: string): Promise<IPluginInstallOperationState | null> {
    this.pruneExpired();
    const local = this.operations.get(operationId);
    if (local) return local;
    if (!this.shared) return null;
    return (await this.shared.get(PluginInstallOperationService.sharedKey(operationId)).catch(() => null)) || null;
  }

  /** The batch being installed now, whoever started it. A check that found nothing to update is not one. */
  async runningBatch(): Promise<IPluginInstallOperationState | null> {
    const local = [...this.operations.values()].find((operation) => PluginInstallOperationService.isRunningBatch(operation));
    if (local || !this.shared) return local ?? null;
    const shared = await this.shared.get(PluginInstallOperationService.BATCH_KEY).catch(() => null);
    return PluginInstallOperationService.isRunningBatch(shared) ? shared : null;
  }

  private static isRunningBatch(operation: IPluginInstallOperationState | null): boolean {
    return Boolean(operation?.targets) && operation?.status === 'running'
      && Date.now() - Date.parse(operation.updatedAt) < PluginInstallOperationService.SILENT_AFTER_MS;
  }

  private static sharedKey(operationId: string): string {
    return `plugin-install-operation:${operationId}`;
  }

  private share(operation: IPluginInstallOperationState): void {
    if (!this.shared) return;
    const keys = [PluginInstallOperationService.sharedKey(operation.id), ...(operation.targets ? [PluginInstallOperationService.BATCH_KEY] : [])];
    Promise.all(keys.map((key) => this.shared!.set(key, operation, PluginInstallOperationService.TTL_MS / 1000)))
      .catch((error: unknown) => PluginInstallOperationService.logger.warn(`Could not share progress of ${operation.kind} for "${operation.pluginSlug}": ${String((error as Error)?.message ?? error)}`));
  }

  private reportProgress(operationId: string, progress: IPluginInstallProgress): void {
    const operation = this.operations.get(operationId);
    if (!operation) {
      return;
    }

    operation.phase = progress.phase;
    operation.message = progress.message;
    operation.messageKey = progress.messageKey;
    operation.messageParams = progress.messageParams;
    if (progress.heldForCore) operation.heldForCore = progress.heldForCore;
    if (progress.failedUpdates) operation.failedUpdates = progress.failedUpdates;
    if (progress.updatedSlugs) operation.updatedSlugs = progress.updatedSlugs;
    if (progress.targets) {
      operation.targets = progress.targets;
      operation.batchStep = progress.messageParams;
    }
    if (progress.updatedSlugs) operation.batchStep = undefined; // the batch's last word
    operation.updatedAt = new Date().toISOString();

    if (progress.dependencySlug && !operation.dependencySlugs.includes(progress.dependencySlug)) {
      operation.dependencySlugs = [...operation.dependencySlugs, progress.dependencySlug];
    }

    if (progress.migrationName && !operation.migrationNames.includes(progress.migrationName)) {
      operation.migrationNames = [...operation.migrationNames, progress.migrationName];
    }
    this.share(operation);
  }

  private complete(operationId: string): void {
    const operation = this.operations.get(operationId);
    if (!operation) {
      return;
    }

    operation.status = 'completed';
    // The execute fn SCHEDULES the process restart and returns — the restart is still ~2.5s away
    // when this runs. The phase is the only signal clients key restart-recovery on; overwriting it
    // made a batch update look fully done while the api was about to go down for a minute.
    // 'held-for-core' is a batch that installed nothing because every update waits for the core; the
    // console must not read it as a finished batch and report "0 updates installed".
    if (operation.phase !== 'restart-required' && operation.phase !== 'held-for-core') {
      operation.phase = 'completed';
    }
    if (!operation.message) {
      operation.message = `Completed ${operation.kind} for "${operation.pluginSlug}".`;
      operation.messageKey = 'completed';
    }
    operation.updatedAt = new Date().toISOString();
    this.share(operation);
  }

  private fail(operationId: string, error: unknown): void {
    const operation = this.operations.get(operationId);
    if (!operation) {
      return;
    }

    operation.status = 'failed';
    operation.phase = 'failed';
    operation.error = error instanceof Error ? error.message : String(error);
    operation.message = operation.error;
    // The error is the failing step's own words; the console shows it as given, unless it can word it itself.
    operation.messageKey = error instanceof PlatformUpdatingError ? error.messageKey : undefined;
    operation.messageParams = undefined;
    operation.updatedAt = new Date().toISOString();
    // The admin polls this record and shows the message; the LOG must say it too, or a failed install
    // leaves no trace once the operation is pruned from memory.
    PluginInstallOperationService.logger.warn(`${operation.kind} for "${operation.pluginSlug}" failed: ${operation.error}`);
    this.share(operation);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [operationId, operation] of this.operations.entries()) {
      const updatedAt = new Date(operation.updatedAt).getTime();
      if (Number.isFinite(updatedAt) && now - updatedAt > PluginInstallOperationService.TTL_MS) {
        this.operations.delete(operationId);
      }
    }
  }
}