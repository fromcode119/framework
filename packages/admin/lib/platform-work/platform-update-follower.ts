import { DeployReasonText } from '@/lib/platform-work/deploy-reason-text';
import { ConsoleScopeHeaders } from '@fromcode119/core/client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { UpdateStepText } from '@/lib/platform-work/update-step-text';
import { PlatformWorkSeen } from '@/lib/platform-work/platform-work-seen';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';
import { IPlatformWork } from '@/lib/platform-work/interfaces/platform-work.interface';
import { IPlatformWorkNotice } from '@/lib/platform-work/interfaces/platform-work-notice.interface';

/**
 * Follows the platform's own update from any page of the console. The updater service does the work and
 * reports it; this only reads those reports, so an update nobody pressed a button for is shown too.
 */
export class PlatformUpdateFollower {
  private static readonly ID = 'platform';
  private static readonly POLL_MS = 5000;
  private static readonly TIMEOUT_MS = 30 * 60 * 1000;

  /** An update was just asked for. */
  static begin(): void {
    if (PlatformWorkTracker.isRunning(PlatformWorkKind.PLATFORM)) return;
    void PlatformUpdateFollower.follow(PlatformWorkTracker.begin({
      id: PlatformUpdateFollower.ID, kind: PlatformWorkKind.PLATFORM, message: AdminI18n.t('settings.updates.applyingUpdate'),
    }));
  }

  /** Picks up an update that is already running: an automatic one, or one asked for in another browser. */
  static async detect(): Promise<void> {
    const update = (await PlatformUpdateFollower.read())?.selfUpdate;
    if (update?.updaterRunning && PlatformUpdateFollower.isActive(update)) PlatformUpdateFollower.begin();
  }

  /** An update that ended while nobody looked at this console. */
  static missed(update: { at: string; state: string; to: string; error: string }): void {
    if (PlatformWorkTracker.isRunning(PlatformWorkKind.PLATFORM) || !PlatformWorkSeen.isNews(PlatformWorkKind.PLATFORM, update.at)) return;
    PlatformWorkTracker.tell(PlatformUpdateFollower.result({ status: update }));
  }

  static async follow(work: IPlatformWork): Promise<void> {
    while (Date.now() - work.startedAt < PlatformUpdateFollower.TIMEOUT_MS) {
      const check = await PlatformUpdateFollower.read();
      const update = check?.selfUpdate;
      // An answer without the updater's side: this installation does not update itself this way.
      if (check && !update) break;
      if (update && !PlatformUpdateFollower.isActive(update)) {
        PlatformWorkSeen.remember(PlatformWorkKind.PLATFORM, update.status?.finishedAt);
        PlatformWorkTracker.finish(work.id, PlatformUpdateFollower.result(update));
        return;
      }
      PlatformWorkTracker.report(work.id, { message: PlatformUpdateFollower.progress(update) });
      await new Promise((resolve) => setTimeout(resolve, PlatformUpdateFollower.POLL_MS));
    }
    PlatformWorkTracker.finish(work.id);
  }

  /** What the update is at right now, said anew at every look: a reason that has passed must not stay on screen. */
  private static progress(update: any): string {
    if (!update) return AdminI18n.t('lib.theApiIsRestartingWaiting');
    if (update.status?.state === 'updating') {
      return AdminI18n.t('settings.updates.selfUpdate.updating', { to: update.status.to, step: UpdateStepText.of(update.status.step) });
    }
    if (update.plan?.reason === 'waitingPlugins') return AdminI18n.t('settings.updates.selfUpdate.waitingPlugins', { version: update.plan.heldBy });
    return AdminI18n.t('settings.updates.applyingUpdate');
  }

  /** Null while the api does not answer, which in the middle of an update is expected. */
  private static read(): Promise<any> {
    return AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.UPDATE_CHECK, { noDedupe: true, headers: ConsoleScopeHeaders.platform() }).catch(() => null);
  }

  /** Asked for or being installed. One held back because rolling was not possible waits for the operator. */
  private static isActive(update: any): boolean {
    if (update.plan?.reason === 'heldRolling') return false;
    return update.status?.state === 'updating' || (Boolean(update.requested) && update.updaterRunning);
  }

  private static result(update: any): IPlatformWorkNotice[] {
    const { status, plan } = update;
    const title = AdminI18n.t('settings.updates.systemUpdates');
    if (plan?.reason === 'heldRolling') {
      return [{ type: NotificationType.INFO, title, message: AdminI18n.t('settings.updates.selfUpdate.heldRolling', { version: plan.heldBy, reason: DeployReasonText.of(status?.deployReason) }) }];
    }
    if (status?.state === 'failed' || status?.state === 'rolledBack') {
      return [{ type: NotificationType.ERROR, title, message: AdminI18n.t(`settings.updates.selfUpdate.${status.state}`, { to: status.to, error: status.error }) }];
    }
    if (status?.state === 'succeeded') {
      return [{ type: NotificationType.SUCCESS, title, message: AdminI18n.t('settings.updates.selfUpdate.succeeded', { to: status.to }), reload: true }];
    }
    return update.updaterRunning ? [] : [{ type: NotificationType.ERROR, title, message: AdminI18n.t('settings.updates.selfUpdate.notRunning') }];
  }
}
