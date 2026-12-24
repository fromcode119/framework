import { AppPathConstants, CoercionUtils } from '@fromcode119/core/client';
import { AdminPathUtils } from '@/lib/admin-path';

/**
 * Where a notification leads, and what it says without that address. An alert is written once, for the
 * email and the bell, so its last line is often "Open it: https://…/admin/orders/7". In the bell that is
 * a button, not an address to read.
 */
export class NotificationLink {
  /** A closing line that ends in an address, with or without words before it. */
  private static readonly CLOSING = /(?:^|\n)[^\n]*?((?:https?:\/\/|\/)[^\s]+)\s*$/;

  private static readonly STANDARD_MOUNT = `${AppPathConstants.ADMIN.ADMIN.BASE}/`;

  private constructor(readonly link: string, readonly body: string) {}

  static of(notification: Record<string, any>): NotificationLink {
    const body = CoercionUtils.toString(notification.body);
    const declared = NotificationLink.local(CoercionUtils.toString(notification.link));
    const closing = NotificationLink.CLOSING.exec(body);
    if (declared.startsWith('/')) {
      // The email's own copy of the address says the same as the button, whichever console host it names.
      const repeated = closing && NotificationLink.pathOf(closing[1]).endsWith(declared);
      return new NotificationLink(declared, repeated ? body.slice(0, closing.index).trimEnd() : body);
    }
    const link = closing ? NotificationLink.local(NotificationLink.inConsole(closing[1])) : '';
    return link ? new NotificationLink(link, body.slice(0, closing!.index).trimEnd()) : new NotificationLink('', body);
  }

  /** A path that stays on this console, or '': `//host` and `/\host` read like paths and lead to another site. */
  private static local(path: string): string {
    if (!path.startsWith('/')) return '';
    try {
      // What is checked is what is returned: `/.//host` is a path here and `//host` once it is resolved.
      const url = new URL(path, window.location.origin);
      return url.origin === window.location.origin && !url.pathname.startsWith('//') ? `${url.pathname}${url.search}${url.hash}` : '';
    } catch { return ''; }
  }

  private static pathOf(address: string): string {
    try { return new URL(address, window.location.origin).pathname; } catch { return ''; }
  }

  /** The console path of an address in this console, or '' for any other address. */
  private static inConsole(address: string): string {
    const base = AdminPathUtils.basePath();
    let url: URL;
    try { url = new URL(address, window.location.origin); } catch { return ''; }
    if (!address.startsWith('/') && url.host !== window.location.host) return '';
    // Written before the console's address was known: the standard mount, in a console served at the root.
    if (address.startsWith('/') && !base) return url.pathname.startsWith(NotificationLink.STANDARD_MOUNT) ? `${url.pathname.slice(NotificationLink.STANDARD_MOUNT.length - 1)}${url.search}${url.hash}` : '';
    if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) return '';
    return `${AdminPathUtils.stripBase(url.pathname)}${url.search}${url.hash}`;
  }
}
