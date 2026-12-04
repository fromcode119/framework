import type { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminServices } from '@/lib/admin-services';
import { LocalizedField } from '@/components/ui/view/localized-field.client';
import { LocaleScope } from '@/components/ui/enums/locale-scope.enum';
import { Input } from '@/components/ui/view/input.client';
import { ThemeLocalizedText } from '@/lib/theme-localized-text';

/** Edits one `localizedText` theme variable: a language switcher over the site's enabled languages and one text per language. */
export class ThemeLocalizedTextControl extends AdminComponent {
  declare props: Pick<ThemeLocalizedTextControl, 'value' | 'onChange'>;

  /** The stored variable string: a plain text or a JSON locale map. */
  @prop declare value: string | undefined;
  @prop declare onChange: (next: string) => void;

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
            value={ThemeLocalizedText.read(this.value, locale, defaultLocale)}
            onChange={(e) => this.onChange(ThemeLocalizedText.write(this.value, locale, e.target.value, defaultLocale))}
          />
        )}
      />
    );
  }
}
