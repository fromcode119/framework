import type { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminServices } from '@/lib/admin-services';
import { LocalizedField } from '@/components/ui/view/localized-field.client';
import { LocaleScope } from '@/components/ui/enums/locale-scope.enum';
import { Input } from '@/components/ui/view/input.client';
import { ThemeLocalizedText } from '@/lib/theme-localized-text';

/** Edits one `localizedText` theme variable: a language switcher over the site's enabled languages and one text per language, each in its own variable. */
export class ThemeLocalizedTextControl extends AdminComponent {
  declare props: Pick<ThemeLocalizedTextControl, 'name' | 'variables' | 'onChange'>;

  /** The setting key; the default language is stored under it, the others under `<key>_<locale>`. */
  @prop declare name: string;
  /** Every theme variable being edited, so each language is read from its own variable. */
  @prop declare variables: Record<string, string>;
  /** Writes one variable (not necessarily `name`). */
  @prop declare onChange: (variableName: string, next: string) => void;

  private get defaultLocale(): string {
    const localization = AdminServices.getInstance().localization;
    const settings = this.runtime?.globalSettings ?? {};
    return localization.resolveFrontendLocale(settings, localization.parseLocaleRegistry(settings));
  }

  render(): ReactNode {
    const defaultLocale = this.defaultLocale;
    return (
      <LocalizedField
        label=""
        localeScope={LocaleScope.FRONTEND}
        input={(locale) => (
          <Input
            type="text"
            value={ThemeLocalizedText.read(this.variables, this.name, locale, defaultLocale)}
            onChange={(e) => this.onChange(ThemeLocalizedText.variableName(this.name, locale, defaultLocale), e.target.value)}
          />
        )}
      />
    );
  }
}
