import { ConsoleScopeHeaders } from '@fromcode119/core/client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IPluginInstallOperation } from '@/lib/interfaces/plugin-install-operation.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PluginInstallProgressCopy } from '@/lib/plugin-install-progress-copy';
import { PluginVersionWaitService } from '@/lib/plugin-version-wait-service';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';

export class PluginInstallOperationService {
  private static readonly POLL_INTERVAL_MS = 800;
  private static readonly TIMEOUT_MS = 10 * 60 * 1000;
  private static readonly RESTART_RECOVERY_TIMEOUT_MS = 90 * 1000;
  private static readonly RESTART_RECOVERY_POLL_INTERVAL_MS = 1000;
  /** A platform update may take the api away for longer than a plugin's restart does. */
  private static readonly PLATFORM_RECOVERY_TIMEOUT_MS = 10 * 60 * 1000;

  static async startMarketplaceInstall(slug: string, version?: string): Promise<{ operationId: string; dependencies: string[] }> {
    const normalizedVersion = String(version || '').trim();
    const endpoint = normalizedVersion
      ? `${AdminConstants.ENDPOINTS.PLUGINS.INSTALL(slug)}?version=${encodeURIComponent(normalizedVersion)}`
      : AdminConstants.ENDPOINTS.PLUGINS.INSTALL(slug);
    const response = await AdminApi.post(endpoint, {}) as {
      operationId?: string;
      dependencies?: string[];
    };

    const operationId = String(response?.operationId || '').trim();
    if (!operationId) {
      throw new Error('Plugin install operation could not be started.');
    }

    PlatformWorkTracker.begin({ id: operationId, kind: PlatformWorkKind.PLUGIN, targets: normalizedVersion ? { [slug]: normalizedVersion } : {}, message: slug });

    return {
      operationId,
      dependencies: Array.isArray(response?.dependencies) ? response.dependencies : [],
    };
  }

  static async startArchiveInstall(uploadId: string): Promise<string> {
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.PLUGINS.UPLOAD_COMPLETE, { uploadId }) as { operationId?: string };
    const operationId = String(response?.operationId || '').trim();
    if (!operationId) {
      throw new Error('Plugin archive install operation could not be started.');
    }

    PlatformWorkTracker.begin({ id: operationId, kind: PlatformWorkKind.PLUGIN });

    return operationId;
  }

  /**
   * Sees an install or update to its end for the page that started it, and shows it console-wide meanwhile.
   * A plugin that runs inside the api is only new once the api is back, so that restart belongs to the wait.
   */
  static async waitForCompletion(
    operationId: string,
    onUpdate?: (operation: IPluginInstallOperation) => void,
  ): Promise<IPluginInstallOperation> {
    try {
      const finished = await this.watch(operationId, onUpdate);
      const target = Object.entries(PlatformWorkTracker.find(operationId)?.targets || {})[0];
      if (target && this.shouldRecoverFromRestart(finished)) await PluginVersionWaitService.waitForInstalledVersion(target[0], target[1]);
      return finished;
    } finally {
      PlatformWorkTracker.finish(operationId);
    }
  }

  /**
   * Polls the operation until it completes or fails. `last` is its last known answer, when an earlier
   * document was following it. An api that does not answer for a while is waited for: the operation runs
   * on the server and does not stop because one question about it went unanswered.
   */
  static async watch(
    operationId: string,
    onUpdate?: (operation: IPluginInstallOperation) => void,
    last: IPluginInstallOperation | null = null,
  ): Promise<IPluginInstallOperation> {
    let startedAt = Date.now();
    let lastAnswerAt = startedAt;
    let lastOperation = last;

    while (Date.now() - startedAt < this.TIMEOUT_MS) {
      let operation: IPluginInstallOperation | undefined;
      try {
        // The operation is the platform's, whichever part of the console the reader is in by now.
        const response = await AdminApi.get(
          AdminConstants.ENDPOINTS.PLUGINS.INSTALL_OPERATION(operationId),
          { noDedupe: true, headers: ConsoleScopeHeaders.platform() },
        ) as { operation?: IPluginInstallOperation };
        operation = response?.operation ? PluginInstallProgressCopy.localize(response.operation) : undefined;
        lastAnswerAt = Date.now();
      } catch (error) {
        if (this.shouldRecoverFromRestart(lastOperation)) return this.recovered(lastOperation, onUpdate);
        if (!PluginVersionWaitService.isTransientRestartError(error) || Date.now() - lastAnswerAt > this.unansweredFor(lastOperation)) throw error;
        await new Promise((resolve) => setTimeout(resolve, this.RESTART_RECOVERY_POLL_INTERVAL_MS));
        continue;
      }

      if (!operation) {
        if (this.shouldRecoverFromRestart(lastOperation)) return this.recovered(lastOperation, onUpdate);
        throw new Error('Plugin install operation status is unavailable.');
      }

      lastOperation = operation;
      // Waiting for the platform's own update is not this operation taking long.
      if (this.waitsForPlatform(operation)) startedAt = Date.now();
      PlatformWorkTracker.report(operationId, { operation, message: operation.message, ...this.percentOf(operationId, operation) });
      onUpdate?.(operation);

      if (operation.status === 'completed') return operation;
      if (operation.status === 'failed') {
        throw new Error((operation.messageKey && operation.message) || operation.error || operation.message || AdminI18n.t('lib.pluginInstallFailed'));
      }

      await new Promise((resolve) => setTimeout(resolve, this.POLL_INTERVAL_MS));
    }

    throw new Error('Plugin install operation timed out.');
  }

  /** How much of a batch is done, from the count of updates it says remain. Its last step leaves it as it was. */
  private static percentOf(operationId: string, operation: IPluginInstallOperation): { percent?: number | null } {
    const total = Object.keys(PlatformWorkTracker.find(operationId)?.targets || {}).length;
    const remaining = Number(operation.batchStep?.remaining ?? NaN);
    if (total < 2 || !Number.isFinite(remaining)) return {};
    // Before the first one is done the bar only says that it is going; an empty one looks stuck.
    return { percent: remaining < total ? Math.round(((total - remaining) / total) * 100) : null };
  }

  private static waitsForPlatform(operation: IPluginInstallOperation | null): boolean {
    return operation?.phase === 'waiting-for-platform';
  }

  /** How long questions about the operation may go unanswered before it is given up. */
  private static unansweredFor(operation: IPluginInstallOperation | null): number {
    return this.waitsForPlatform(operation) ? this.PLATFORM_RECOVERY_TIMEOUT_MS : this.RESTART_RECOVERY_TIMEOUT_MS;
  }

  private static async recovered(
    operation: IPluginInstallOperation,
    onUpdate?: (operation: IPluginInstallOperation) => void,
  ): Promise<IPluginInstallOperation> {
    const recovered = await this.recoverAfterRestart(operation);
    onUpdate?.(recovered);
    return recovered;
  }

  private static shouldRecoverFromRestart(operation: IPluginInstallOperation | null): operation is IPluginInstallOperation {
    return operation?.phase === 'restart-required';
  }

  private static async recoverAfterRestart(operation: IPluginInstallOperation): Promise<IPluginInstallOperation> {
    const recoveryStartedAt = Date.now();

    while (Date.now() - recoveryStartedAt < this.RESTART_RECOVERY_TIMEOUT_MS) {
      try {
        await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.HEALTH, { noDedupe: true });

        return {
          ...operation,
          status: 'completed',
          phase: 'completed',
          message: AdminI18n.t('lib.pluginIsInstalledTheApi', { pluginSlug: operation.pluginSlug }),
          updatedAt: new Date().toISOString(),
        };
      } catch {
        await new Promise((resolve) => setTimeout(resolve, this.RESTART_RECOVERY_POLL_INTERVAL_MS));
      }
    }

    throw new Error(`Plugin "${operation.pluginSlug}" was installed, but the API did not recover after restart.`);
  }
}
