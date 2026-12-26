import bg from '@/i18n/bg.json';
import es from '@/i18n/es.json';
import pt from '@/i18n/pt.json';
import de from '@/i18n/de.json';
import fr from '@/i18n/fr.json';
import it from '@/i18n/it.json';
import nl from '@/i18n/nl.json';
import pl from '@/i18n/pl.json';
import sv from '@/i18n/sv.json';
import da from '@/i18n/da.json';
import nb from '@/i18n/nb.json';
import fi from '@/i18n/fi.json';
import { LocalizationUtils } from '@fromcode119/core/client';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';

/**
 * Every language of the storefront's own copy except English, which `FrontendCopy` carries itself.
 * Server-only: the runtime bundle would otherwise ship every language to every visitor. A document
 * carries its own language (`forLocale`) and the runtime registers it before hydrating.
 *
 * A new language is one more JSON file and one more entry in `PACKS`.
 */
export class FrontendCopyLocales {
  private static readonly PACKS: Record<string, Record<string, unknown>> = { bg, es, pt, de, fr, it, nl, pl, sv, da, nb, fi };

  /** One language's copy; empty for English and for a language with no pack. */
  static forLocale(locale: string): Record<string, unknown> {
    const short = LocalizationUtils.normalizeLocaleCode(locale || '', { short: true });
    return (short && FrontendCopyLocales.PACKS[short]) || {};
  }

  private static registered = false;

  /** Every non-English language into `FrontendCopy`. Idempotent; the server calls it before rendering. */
  static register(): void {
    if (FrontendCopyLocales.registered) return;
    Object.entries(FrontendCopyLocales.PACKS).forEach(([locale, pack]) => FrontendCopy.register(locale, pack));
    FrontendCopyLocales.registered = true;
  }

  static {
    FrontendCopyLocales.register();
  }
}
