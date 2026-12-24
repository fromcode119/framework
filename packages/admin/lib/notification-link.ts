import { CoercionUtils } from '@fromcode119/core/client';
import { AdminPathUtils } from '@/lib/admin-path';

/**
 * Where a notification leads, and what it says without that address. An alert is written once, for the
 * email and the bell, so its last line is often "Open it: https://…/admin/orders/7". In the bell that is
 * a button, not an address to read.
 */
export class NotificationLink {
  /** A closing line that ends in an address, with or without words before it. */
  private static readonly CLOSING = /(?:^|\n)[^\n]*?((?:https?:\/\/|\/)[^\s]+)\s*$/;

  private constructor(readonly link: string, readonly body: string) {}

  static of(notification: Record<string, any>): NotificationLink {
    const body = CoercionUtils.toString(notification.body);
    const declared = CoercionUtils.toString(notification.link);
    if (declared.startsWith('/')) return new NotificationLink(declared, body);
    const closing = NotificationLink.CLOSING.exec(body);
    const link = closing ? NotificationLink.inConsole(closing[1]) : '';
    return link ? new NotificationLink(link, body.slice(0, closing!.index).trimEnd()) : new NotificationLink('', body);
  }

  /** The console path of an address in this console, or '' for any other address. */
  private static inConsole(address: string): string {
    const base = AdminPathUtils.basePath();
    let url: URL;
    try { url = new URL(address, window.location.origin); } catch { return ''; }
    if (address.startsWith('/') ? !base : url.host !== window.location.host) return '';
    if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) return '';
    return `${AdminPathUtils.stripBase(url.pathname)}${url.search}${url.hash}`;
  }
}
