import { SiteIcon, SiteIconChoice } from '@fromcode119/core/client';
import { FrontendConfigCache } from '../resolution/frontend-config-cache';

/**
 * A site icon (`/favicon.ico`, `/apple-touch-icon.png`): the file `/system/frontend` names (`siteIcon`: the one picked
 * in Settings → General, else the active theme's own), else the platform's mark, which the storefront ships.
 *
 * A named file is a REDIRECT to its own address on this host, not bytes fetched and copied: an upload lives at
 * `/uploads/…`, which is not an api route, and the browser then caches the file under its own long-lived headers. The
 * redirect itself is kept short, so a newly picked icon shows within the hour.
 */
export class SiteIconFile {
  /** The storefront's own file (under its `public/`) served when the site names no icon. */
  static readonly PLATFORM_MARK = '/brand/fromcode-framework-mark.png';
  static readonly PLATFORM_MARK_TYPE = 'image/png';
  static readonly REDIRECT_CACHE = 'public, max-age=3600';
  static readonly FILE_CACHE = 'public, max-age=86400';

  /** The path of the icon file the site names; null for the platform's mark, also when the payload cannot be read. */
  static async named(pick: (icon: SiteIcon) => SiteIconChoice, logLabel: string): Promise<string | null> {
    try {
      const choice = pick(SiteIcon.from((await FrontendConfigCache.read())?.siteIcon));
      return choice.isPlatform ? null : choice.path;
    } catch (error) {
      console.error(`[frontend/${logLabel}] Failed to resolve the site icon:`, error);
      return null;
    }
  }

  static redirect(path: string): Response {
    return new Response(null, { status: 302, headers: { Location: path, 'Cache-Control': SiteIconFile.REDIRECT_CACHE } });
  }
}
