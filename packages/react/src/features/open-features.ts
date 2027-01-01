import { BrowserStateClient, CookieConstants, SystemConstants } from '@fromcode119/core/client';
import { Platform } from '@fromcode119/react-class-components';
import { AccountPageRecords } from '@react/account/account-page-records';

/**
 * Which features are open to the person looking at the page. The api decides and refuses; this only keeps the
 * page from offering what would be refused.
 *
 * What is open to whoever asked for the page comes with the site's settings. A page kept for everybody knows nobody,
 * so a signed-in person's own list comes inside their account page, or is asked for once (`load`). Until it is known,
 * a feature stays hidden.
 */
export class OpenFeatures {
  /** The account page's own record of it. */
  static readonly RECORD = 'account:features';
  /** Browser only: a server process draws many people's pages. */
  private static mine: readonly string[] | null = null;
  private static asking: Promise<void> | null = null;

  /** The id a plugin's own feature key has on the platform. */
  static idOf(pluginSlug: string, key: string): string {
    return `plugin:${pluginSlug}:${key}`;
  }

  static includes(featureId: string, globalSettings: Record<string, any> | undefined): boolean {
    const everyone = globalSettings?.[SystemConstants.OPEN_FEATURES_NAMESPACE]?.open;
    return (OpenFeatures.known() ?? (Array.isArray(everyone) ? everyone : [])).includes(featureId);
  }

  /** Whether this person's own list is still to be asked for: somebody is signed in and the page came without it. */
  static isUnknown(globalSettings: Record<string, any> | undefined): boolean {
    return Platform.isBrowser && !OpenFeatures.known() && !globalSettings?.[SystemConstants.OPEN_FEATURES_NAMESPACE]?.own && Boolean(new BrowserStateClient().readCookie(CookieConstants.AUTH_CSRF));
  }

  /** Asks once per visit. An answer that does not come leaves what is open to everyone. */
  static load(api: any): Promise<void> {
    OpenFeatures.asking ??= (async () => {
      try {
        const answer = await api.get(SystemConstants.API_PATH.SYSTEM.FEATURES, { silent: true });
        if (Array.isArray(answer?.open)) OpenFeatures.mine = answer.open;
      } catch {
        OpenFeatures.asking = null;
      }
    })();
    return OpenFeatures.asking;
  }

  /** The person's list. Kept from the page's record, which is gone once they move on to another section. */
  private static known(): readonly string[] | null {
    if (OpenFeatures.mine) return OpenFeatures.mine;
    const open = AccountPageRecords.read<{ open?: string[] }>(OpenFeatures.RECORD)?.open;
    if (!Array.isArray(open)) return null;
    if (Platform.isBrowser) OpenFeatures.mine = open;
    return open;
  }
}
