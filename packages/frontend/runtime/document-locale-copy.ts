import { ContextBridge } from '@fromcode119/react/context-bridge';
import { FrameworkTranslations } from '@fromcode119/react/i18n/framework-translations';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';
import { FrontendRuntimeConfig } from '@/runtime/frontend-runtime-config';

/**
 * Registers the framework's own copy in the document's language, which the document carries because the
 * runtime bundle ships English only. Runs after the pre-boot bridge is installed and before any bundle
 * evaluates, so the hydrating render reads the same words the server painted.
 */
export class DocumentLocaleCopy {
  static adopt(config: FrontendRuntimeConfig): void {
    const locale = FrameworkTranslations.normalizeLocale(config.locale);
    if (Object.keys(config.frameworkCopy).length) {
      FrameworkTranslations.register(locale, config.frameworkCopy);
      ContextBridge.registerTranslations({ [locale]: config.frameworkCopy });
    }
    FrontendCopy.register(locale, config.frontendCopy);
  }
}
