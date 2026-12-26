import { ILoadedPlugin, ConsoleScopeHeaders, VersionComparisonService } from '@fromcode119/core/client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { IPluginInstallOperation } from '@/lib/interfaces/plugin-install-operation.interface';
import { PluginBatchUpdateReport } from '@/lib/plugin-batch-update-report';
import { PluginInstallOperationService } from '@/lib/plugin-install-operation-service';
import { PlatformWorkSeen } from '@/lib/platform-work/platform-work-seen';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';
import { IPlatformWork } from '@/lib/platform-work/interfaces/platform-work.interface';
import { IPlatformWorkNotice } from '@/lib/platform-work/interfaces/platform-work-notice.interface';

/**
 * Every plugin with an available update, in ONE server-side batch: the api replaces them all and
 * restarts at most once, at the end. Started from the installed list and from the marketplace alike,
 * and followed by the console, so it is seen to its end from whatever page is open by then.
 */
export class PluginUpdateAll {
  /** An api boot with a full plugin set takes about a minute; the budget outlives it with margin. */
  private static readonly SETTLE_TIMEOUT_MS = 150 * 1000;
  private static readonly SETTLE_POLL_MS = 2000;

  /** `targets`: the version each plugin is to end at, by slug. Rejects when the batch could not be started. */
  static async start(targets: Record<string, string>): Promise<void> {
    if (PlatformWorkTracker.isRunning(PlatformWorkKind.UPDATE_ALL)) return;
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.PLUGINS.UPDATE_ALL);
    if (!response?.operationId) throw new Error(response?.error || AdminI18n.t('plugins.list.batchNotStarted'));
    PluginUpdateAll.begin(String(response.operationId), targets);
  }

  /** A batch nobody started from this page: the hourly check, or "Update all" pressed in another browser. */
  static found(operation: IPluginInstallOperation): void {
    if (PlatformWorkTracker.find(operation.id)) return; // one plugin's update, already followed as that
    PluginUpdateAll.begin(operation.id, operation.targets ?? {});
  }

  /** Updates the hourly check installed while nobody looked at this console. */
  static missed(batch: { at: string; slugs: string[] }): void {
    if (PlatformWorkTracker.isRunning(PlatformWorkKind.UPDATE_ALL) || !PlatformWorkSeen.isNews(PlatformWorkKind.UPDATE_ALL, batch.at)) return;
    const message = `${AdminI18n.t('plugins.list.someUpdatesInstalled', { count: batch.slugs.length })} ${batch.slugs.join(', ')}`;
    PlatformWorkTracker.tell([{ type: NotificationType.SUCCESS, title: AdminI18n.t('plugins.list.pluginsUpdated'), message }]);
  }

  private static begin(id: string, targets: Record<string, string>): void {
    // The console may have found the batch before the button's own answer arrived.
    if (PlatformWorkTracker.isRunning(PlatformWorkKind.UPDATE_ALL)) return;
    void PluginUpdateAll.follow(PlatformWorkTracker.begin({
      id, kind: PlatformWorkKind.UPDATE_ALL, targets, message: AdminI18n.t('plugins.list.startingUpdates', { count: Object.keys(targets).length }),
    }));
  }

  static async follow(work: IPlatformWork): Promise<void> {
    const notices: IPlatformWorkNotice[] = [];
    const say = (type: NotificationType, title: string, message: string): void => { notices.push({ type, title, message }); };
    try {
      const finished = await PluginUpdateAll.outcome(work);
      const expected = PluginUpdateAll.expected(work, finished);
      if (!(await PluginUpdateAll.settled(work.id, expected))) {
        say(NotificationType.ERROR, AdminI18n.t('plugins.list.updateNotConfirmed'), AdminI18n.t('plugins.list.theUpdatesWereAppliedBut'));
      } else if (finished?.heldForCore || finished?.failedUpdates) {
        const count = finished.updatedSlugs?.length ?? Object.keys(expected).length;
        if (count) say(NotificationType.SUCCESS, AdminI18n.t('plugins.list.pluginsUpdated'), AdminI18n.t('plugins.list.someUpdatesInstalled', { count }));
      } else {
        say(NotificationType.SUCCESS, AdminI18n.t('plugins.list.pluginsUpdated'), AdminI18n.t('plugins.list.everyAvailableUpdateIsInstalled'));
      }
      if (finished) PluginBatchUpdateReport.notifyHeldAndFailed(say, finished, (slug) => slug);
    } catch (error: any) {
      say(NotificationType.ERROR, AdminI18n.t('plugins.list.updateAllFailed'), error?.message || AdminI18n.t('plugins.list.theBatchUpdateDidNot'));
    } finally {
      PlatformWorkSeen.remember(PlatformWorkKind.UPDATE_ALL, PlatformWorkTracker.find(work.id)?.operation?.updatedAt);
      PlatformWorkTracker.finish(work.id, notices);
    }
  }

  /** The batch's last word, or null when the api restarted and no longer remembers it. */
  private static async outcome(work: IPlatformWork): Promise<IPluginInstallOperation | null> {
    try {
      return await PluginInstallOperationService.watch(work.id, undefined, work.operation);
    } catch (error: any) {
      if (error?.status === 404) return null;
      throw error;
    }
  }

  /** The versions that must be running once the batch is over: none for an update held back or failed. */
  private static expected(work: IPlatformWork, finished: IPluginInstallOperation | null): Record<string, string> {
    const left = new Set([...(finished?.heldForCore?.slugs || []), ...(finished?.failedUpdates || []).map((failure) => failure.slug)]);
    const landed = finished?.updatedSlugs;
    // A batch that waited for the platform's update learned its versions only when it began.
    const targets = PlatformWorkTracker.find(work.id)?.operation?.targets ?? work.targets;
    return Object.fromEntries(Object.entries(targets).filter(([slug]) => (landed ? landed.includes(slug) : !left.has(slug))));
  }

  /**
   * The batch reports its end shortly BEFORE the restart it scheduled, so this lives through the
   * downtime: an api that does not answer is restarting, not failing. False when the budget runs out.
   */
  private static async settled(id: string, expected: Record<string, string>): Promise<boolean> {
    const deadline = Date.now() + PluginUpdateAll.SETTLE_TIMEOUT_MS;
    let sawApiDown = false;
    while (Date.now() < deadline) {
      try {
        const installed: ILoadedPlugin[] = await AdminApi.get(AdminConstants.ENDPOINTS.PLUGINS.LIST, { noDedupe: true, headers: ConsoleScopeHeaders.platform() });
        const versions = new Map(installed.map((plugin) => [plugin.manifest.slug, plugin.manifest.version]));
        if (Object.entries(expected).every(([slug, version]) => !versions.has(slug) || !VersionComparisonService.isGreater(version, versions.get(slug)))) return true;
        PlatformWorkTracker.report(id, { message: AdminI18n.t(sawApiDown ? 'lib.apiIsBackWaitingFor' : 'lib.waitingForTheApiRestart') });
      } catch {
        sawApiDown = true;
        PlatformWorkTracker.report(id, { message: AdminI18n.t('lib.theApiIsRestartingWaiting') });
      }
      await new Promise((resolve) => setTimeout(resolve, PluginUpdateAll.SETTLE_POLL_MS));
    }
    return false;
  }
}
