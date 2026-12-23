import { Platform } from '@fromcode119/react-class-components';
import { AdminApi } from '@/lib/api';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { ConsoleEntryStep } from '@/lib/tenants/enums/console-entry-step.enum';

/**
 * Moving a console between sites. Every move is a whole new document: nothing of the previous site may
 * stay in memory behind the new one's name.
 */
export class ConsoleSiteEntry {
  /** This tab has settled in a site, so its address no longer decides which one. */
  private static readonly SETTLED_KEY = 'fc-console-site-settled';

  private static readonly TRIED_KEY = 'fc-console-site-tried';
  private static readonly RETRY_MS = 15000;

  /** Enter a site and open its start page. Rejects with the server's refusal. */
  static async open(tenantId: string, mode?: string): Promise<void> {
    await ConsoleSiteEntry.select(tenantId, mode);
    window.location.assign(AdminPathUtils.toSitePath(AdminConstants.ROUTES.ROOT));
  }

  /** Whether the console was just opened at its bare address, rather than reached from one of its own pages. */
  static isFresh(): boolean {
    if (!Platform.isBrowser) return false;
    if (AdminPathUtils.fromBrowserPath(window.location.pathname) !== AdminConstants.ROUTES.ROOT) return false;
    try {
      if (window.sessionStorage.getItem(ConsoleSiteEntry.SETTLED_KEY)) return false;
    } catch {
      return false;
    }
    return !document.referrer.startsWith(`${window.location.origin}/`);
  }

  static settle(): void {
    try {
      window.sessionStorage.setItem(ConsoleSiteEntry.SETTLED_KEY, '1');
    } catch {
      /* No storage: `isFresh` answers false there, so the address is never asked again either. */
    }
  }

  /** Carries out a step. Resolves false when the page stays as it is, the server having refused the site. */
  static async take({ step, siteId }: { step: ConsoleEntryStep; siteId: string }): Promise<boolean> {
    if (step === ConsoleEntryStep.OPEN_SITE) return ConsoleSiteEntry.go(AdminPathUtils.toSitePath(AdminConstants.ROUTES.ROOT));
    if (step === ConsoleEntryStep.ADD_SITE) return ConsoleSiteEntry.go(AdminPathUtils.toPlatformPath(AdminConstants.ROUTES.SITES.ROOT));
    if (step !== ConsoleEntryStep.ENTER && step !== ConsoleEntryStep.ENTER_AND_OPEN_PLATFORM) return false;
    if (ConsoleSiteEntry.justTried(siteId)) return false;
    const entered = await ConsoleSiteEntry.select(siteId).then(() => true).catch(() => false);
    if (!entered) return false;
    if (step === ConsoleEntryStep.ENTER_AND_OPEN_PLATFORM) return ConsoleSiteEntry.go(AdminPathUtils.toPlatformPath(AdminConstants.ROUTES.SETTINGS.UPDATES));
    window.location.reload();
    return true;
  }

  /**
   * Whether this tab entered the same site a moment ago and still stands outside it: a browser that keeps
   * the old session cookie would otherwise reload for ever.
   */
  private static justTried(siteId: string): boolean {
    try {
      const [tried, at] = (window.sessionStorage.getItem(ConsoleSiteEntry.TRIED_KEY) || '').split('@');
      window.sessionStorage.setItem(ConsoleSiteEntry.TRIED_KEY, `${siteId}@${Date.now()}`);
      return tried === siteId && Date.now() - Number(at) < ConsoleSiteEntry.RETRY_MS;
    } catch {
      return false;
    }
  }

  private static go(address: string): boolean {
    window.location.replace(address);
    return true;
  }

  private static async select(tenantId: string, mode?: string): Promise<void> {
    await AdminApi.post(AdminConstants.ENDPOINTS.AUTH.TENANTS_SELECT, mode ? { tenantId, mode } : { tenantId });
    ConsoleSiteEntry.settle();
  }
}
