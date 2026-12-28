import { ContextBridge } from '@react/context-bridge';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import EN from '@react/controls/i18n/en.json';

/** The words of the framework's own form controls. English is built in; every other language is in `FrameworkLocalePacks`. Registered when this module is evaluated, see `AccountTranslations`. */
export class ControlTranslations {
  static {
    FrameworkTranslations.registerAll({ en: EN as never });
    ContextBridge.registerTranslations({ en: EN });
  }
}
