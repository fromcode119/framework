import { ConsoleScopeHeaders } from '@fromcode119/core/client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PluginInstallOperationService } from '@/lib/plugin-install-operation-service';
import { PluginVersionWaitService } from '@/lib/plugin-version-wait-service';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';
import { PluginUpdateAll } from '@/lib/platform-work/plugin-update-all';
import { PlatformUpdateFollower } from '@/lib/platform-work/platform-update-follower';
import { IPlatformWork } from '@/lib/platform-work/interfaces/platform-work.interface';

/** Takes over, in a newly opened document, the work the one before it was following. */
export class PlatformWorkResumer {
  static resume(): void {
    PlatformWorkTracker.adopt().forEach((work) => {
      if (work.kind === PlatformWorkKind.PLATFORM) void PlatformUpdateFollower.follow(work);
      else if (work.kind === PlatformWorkKind.UPDATE_ALL) void PluginUpdateAll.follow(work);
      else void PlatformWorkResumer.followPlugin(work);
    });
    void PlatformWorkResumer.detect();
  }

  /** Picks up what the platform is updating by itself, or for somebody else, while this console is open. */
  static async detect(): Promise<void> {
    // No answer: the api is restarting. The next question finds what is still running.
    const running = await AdminApi.get(AdminConstants.ENDPOINTS.PLUGINS.RUNNING_WORK, { noDedupe: true, headers: ConsoleScopeHeaders.platform() }).catch(() => null);
    if (running?.plugins) PluginUpdateAll.found(running.plugins);
    if (running?.platform && !PlatformWorkTracker.isRunning(PlatformWorkKind.PLATFORM)) await PlatformUpdateFollower.detect();
    if (running?.ended?.plugins) PluginUpdateAll.missed(running.ended.plugins);
    if (running?.ended?.platform) PlatformUpdateFollower.missed(running.ended.platform);
  }

  /** The page that started it is gone, so its ending is said here. */
  private static async followPlugin(work: IPlatformWork): Promise<void> {
    const [slug, targetVersion] = Object.entries(work.targets)[0] ?? ['', ''];
    try {
      await PluginInstallOperationService.watch(work.id, undefined, work.operation).catch((error: any) => {
        // The api restarted and forgot the operation: the installed version says how it ended.
        if (error?.status !== 404 || !targetVersion) throw error;
      });
      if (targetVersion) await PluginVersionWaitService.waitForInstalledVersion(slug, targetVersion);
      PlatformWorkTracker.finish(work.id, targetVersion
        ? [{ type: NotificationType.SUCCESS, title: AdminI18n.t('plugins.list.installationComplete'), message: AdminI18n.t('plugins.list.wasInstalled', { slug, targetVersion }) }]
        : []);
    } catch (error: any) {
      PlatformWorkTracker.finish(work.id, [{ type: NotificationType.ERROR, title: AdminI18n.t('plugins.list.installationFailed'), message: error?.message || AdminI18n.t('plugins.list.failedToInstall') }]);
    }
  }
}
