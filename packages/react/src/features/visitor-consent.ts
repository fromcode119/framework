import { SystemConstants, VisitorPassState } from '@fromcode119/core/client';
import { Platform } from '@fromcode119/react-class-components';

/**
 * Tells the platform whether this visitor agreed to be counted. Whichever extension shows the site's consent banner
 * calls it with the visitor's answer: on every page once there is one, and when it changes. It also says it is there,
 * with `context.capabilities.provide('visitor.consent')`, so the console knows signed-out visitors can take part.
 *
 * A yes gives the browser a random pass while something on the site is shown to a part of its people, and it counts
 * from the next page; a no takes it back. Nothing is sent when there is nothing to change.
 */
export class VisitorConsent {
  private static sent: boolean | null = null;

  static async announce(agreed: boolean, api: any, globalSettings: Record<string, any> | undefined): Promise<void> {
    if (!Platform.isBrowser || VisitorConsent.sent === agreed) return;
    const pass = VisitorPassState.of(globalSettings?.[SystemConstants.OPEN_FEATURES_NAMESPACE]?.pass);
    const asks = VisitorConsent.sent !== null || pass === VisitorPassState.UNNEEDED || pass === (agreed ? VisitorPassState.WANTED : VisitorPassState.HELD);
    if (!pass || !asks) return;
    VisitorConsent.sent = agreed;
    try {
      await api.post(SystemConstants.API_PATH.SYSTEM.FEATURES_TAKE_PART, { agreed }, { silent: true });
    } catch {
      // The next page says it again.
      VisitorConsent.sent = null;
    }
  }
}
