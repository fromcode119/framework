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

  it('recognises the per-language variable of a localized setting and nothing else', () => {
    const localized = ['navCtaLabel'];
    expect(ThemeLocalizedText.isLanguageVariable('navCtaLabel_nl', localized)).toBe(true);
    expect(ThemeLocalizedText.isLanguageVariable('navCtaLabel_pt-BR', localized)).toBe(true);
    expect(ThemeLocalizedText.isLanguageVariable('navCtaLabel', localized)).toBe(false);
    expect(ThemeLocalizedText.isLanguageVariable('navCtaLabel_Url', localized)).toBe(false);
    expect(ThemeLocalizedText.isLanguageVariable('navCtaUrl_nl', localized)).toBe(false);
  });
});
