import { Platform } from '@fromcode119/react-class-components';
import { AppPathConstants } from '@fromcode119/core/client';
import { AdminScopeHeaderConstants } from '@fromcode119/core/constants/admin-scope-header.constants';
import { ConsoleMountUtils } from '@fromcode119/core/utils/console-mount-utils';
import { AdminAppearanceRegistry } from '@/lib/appearance/admin-appearance-registry';
import { GlobalReadinessService } from '@/lib/global-readiness-service';

/**
 * Loads an external appearance's runtime bundle (served from the mounted appearance dir at
 * `/appearances/<id>/ui/bundle.js`). Importing the bundle self-registers the appearance into the
 * engine (its index.ts calls register). No-op for the built-in default or an already-loaded id.
 * The bundle's `@fromcode119/admin` imports resolve via the admin import map, so we wait for runtime
 * readiness first.
 */
export class AppearanceBundleLoaderService {
  private static readonly loaded = new Set<string>();

  static needsLoad(id: string): boolean {
    const desired = (id || '').trim();
    if (!desired || desired === 'default') return false;
    return !AdminAppearanceRegistry.shared.has(desired) && !AppearanceBundleLoaderService.loaded.has(desired);
  }

  private static injectStylesheet(origin: string, id: string): void {
    if (!Platform.isBrowser) return;
    const linkId = `fc-appearance-css-${id}`;
    if (document.getElementById(linkId)) return;
    const link = document.createElement('link');
    link.id = linkId;
    link.rel = 'stylesheet';
    // No query: the server answers `no-cache` with an ETag, so a rebuilt stylesheet is still seen at
    // once and an unchanged one is a 304 instead of the whole file again.
    link.href = `${origin}${ConsoleMountUtils.prefix(AppPathConstants.ADMIN.APPEARANCES.UI_STYLESHEET(id), AdminScopeHeaderConstants.siteMount(ConsoleMountUtils.current()))}`;
    document.head.appendChild(link);
  }

  /** The bundle's address. Stable, so the browser cache serves it; a retry asks past any cached copy. */
  private static bundleUrl(origin: string, id: string, retry: number): string {
    const url = `${origin}${ConsoleMountUtils.prefix(AppPathConstants.ADMIN.APPEARANCES.UI_BUNDLE(id), AdminScopeHeaderConstants.siteMount(ConsoleMountUtils.current()))}`;
    return retry ? `${url}?retry=${Date.now()}` : url;
  }


  /**
   * Loads (and self-registers) the appearance bundle. Retries a couple of times with a short backoff so a
   * transient fetch/parse failure self-heals instead of silently falling through to the default admin.
   * Returns whether the appearance ended up registered — the caller uses this to fail CLOSED (a contained
   * "workspace unavailable" screen) rather than fail OPEN (leaking the full default console) when a non-default
   * appearance can't load. `true` for the built-in default (nothing to load) or an already-registered id.
   */
  static async ensureLoaded(id: string): Promise<boolean> {
    const desired = (id || '').trim();
    if (!desired || desired === 'default') return true;
    if (AdminAppearanceRegistry.shared.has(desired) || AppearanceBundleLoaderService.loaded.has(desired)) return true;
    await GlobalReadinessService.waitForReady();
    const origin = Platform.isBrowser ? window.location.origin : '';
    // Inject the appearance's own compiled CSS (LESS → dist/appearance.css), then load its bundle.
    AppearanceBundleLoaderService.injectStylesheet(origin, desired);
    const attempts = 2;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      // A console served on a site's path reaches its appearance files under that path too.
      const url = AppearanceBundleLoaderService.bundleUrl(origin, desired, attempt - 1);
      try {
        await import(/* webpackIgnore: true */ url);
      } catch (error) {
        console.warn(`[appearance] failed to load bundle for '${desired}' (attempt ${attempt}/${attempts}):`, error);
      }
      // A bundle can import cleanly yet not register (bad build) — treat "registered" as the real success.
      if (AdminAppearanceRegistry.shared.has(desired)) {
        AppearanceBundleLoaderService.loaded.add(desired);
        return true;
      }
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return AdminAppearanceRegistry.shared.has(desired);
  }
}
