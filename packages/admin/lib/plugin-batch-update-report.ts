import { NotificationType } from '@/components/enums/notification-type.enum';
import { IPluginInstallOperation } from '@/lib/interfaces/plugin-install-operation.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * What an update-all batch could not do, said once each: updates waiting for a newer core are ONE notice
 * naming the plugins and the one fix, and updates that failed are listed by plugin — never one English
 * sentence repeated per plugin.
 */
export class PluginBatchUpdateReport {
  static notifyHeldAndFailed(
    notify: (type: NotificationType, title: string, message: string) => void,
    finished: IPluginInstallOperation,
    nameOf: (slug: string) => string,
  ): void {
    const held = finished.heldForCore;
    if (held?.slugs.length) {
      notify(NotificationType.INFO, AdminI18n.t('plugins.list.updateTheCoreFirst'), AdminI18n.t('plugins.list.updatesWaitForCore', {
        count: held.slugs.length,
        plugins: held.slugs.map(nameOf).join(', '),
        required: held.required,
        running: held.running,
      }));
    }
    if (finished.failedUpdates?.length) {
      notify(NotificationType.ERROR, AdminI18n.t('plugins.list.someUpdatesFailed', { count: finished.failedUpdates.length }),
        finished.failedUpdates.map((failure) => `${nameOf(failure.slug)}: ${failure.error}`).join(' · '));
    }
  }
}
