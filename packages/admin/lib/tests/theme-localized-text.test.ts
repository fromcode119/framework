import { describe, expect, it } from 'vitest';
import { ThemeLocalizedText } from '@/lib/theme-localized-text';

describe('ThemeLocalizedText', () => {
  it('stores the default language under the setting key itself', () => {
    expect(ThemeLocalizedText.variableName('navCtaLabel', 'en', 'en')).toBe('navCtaLabel');
  });

  it('stores every other language under <key>_<locale>', () => {
    expect(ThemeLocalizedText.variableName('navCtaLabel', 'nl', 'en')).toBe('navCtaLabel_nl');
  });

  it('reads each language from its own variable', () => {
    const variables = { navCtaLabel: 'Start', navCtaLabel_nl: 'Begin' };
    expect(ThemeLocalizedText.read(variables, 'navCtaLabel', 'en', 'en')).toBe('Start');
    expect(ThemeLocalizedText.read(variables, 'navCtaLabel', 'nl', 'en')).toBe('Begin');
  });

  it('reads an empty string for a language nobody wrote', () => {
    expect(ThemeLocalizedText.read({ navCtaLabel: 'Start' }, 'navCtaLabel', 'de', 'en')).toBe('');
  });
});
