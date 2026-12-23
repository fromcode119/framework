import { NotificationsContextProxy } from '@core/plugin/context/notifications';
import { RolesContextProxy } from '@core/plugin/context/roles';
import { PlatformAlertLanguage } from '@core/email/platform-alert-language';
import { PluginEmailTemplateFileService } from '@core/plugin/services/plugin-email-template-file-service';

/** Tells the site's administrators about trouble with email in the console's bell — never by email, which may be what is down. */
export class EmailDeliveryBell {
  static readonly NOT_DELIVERED = 'email-not-delivered';
  static readonly LIMIT_NEAR = 'email-limit-near';

  constructor(private readonly manager: any) {} // eslint-disable-line @typescript-eslint/no-explicit-any

  async ring(template: string, data: Record<string, unknown>): Promise<void> {
    const locale = await PlatformAlertLanguage.resolve();
    const message = {
      title: PluginEmailTemplateFileService.render(template, 'subject.txt', data, locale).trim(),
      body: PluginEmailTemplateFileService.render(template, 'txt', data, locale).trim(),
    };
    const notifications = NotificationsContextProxy.createNotificationsProxy(this.manager, 'system');
    for (const userId of await RolesContextProxy.createRolesProxy(this.manager).listUserIdsWithRole('admin')) {
      await notifications.notifyUser(Number(userId), message);
    }
  }
}
