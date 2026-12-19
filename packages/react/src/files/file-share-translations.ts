import { ContextBridge } from '@react/context-bridge';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import EN from '@react/files/i18n/en.json';
import BG from '@react/files/i18n/bg.json';
import ES from '@react/files/i18n/es.json';
import PT from '@react/files/i18n/pt.json';
import DE from '@react/files/i18n/de.json';
import FR from '@react/files/i18n/fr.json';
import IT from '@react/files/i18n/it.json';

/**
 * The share page's words, registered twice on purpose.
 *
 * Into {@link FrameworkTranslations} so the page speaks the right language with no theme, no plugin and
 * no context provider — a share link lands on a stranger's browser and has to work on any install. And
 * into the context bridge as well, so a theme or plugin can still override the copy the normal way when
 * the provider IS present.
 */
export class FileShareTranslations {
  private static bridged = false;

  static register(): void {
    // Framework-level: synchronous, no bridge, cannot fail.
    FrameworkTranslations.registerAll({ en: EN as any, bg: BG as any, es: ES as any, pt: PT as any, de: DE as any, fr: FR as any, it: IT as any });

    if (FileShareTranslations.bridged) return;
    try {
      ContextBridge.registerTranslations({ en: EN, bg: BG, es: ES, pt: PT, de: DE, fr: FR, it: IT });
      FileShareTranslations.bridged = true;
    } catch {
      // Bridge not ready — the framework copy above already covers the page, so this is not a failure.
    }
  }

  /**
   * Registered when this module is evaluated — before any render, on the server as in the browser —
   * never from a `render()`: the bridge half updates the context provider's state, and doing that while
   * another component renders is a cross-component update React rejects.
   */
  static {
    FileShareTranslations.register();
  }
}
