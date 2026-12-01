import { describe, expect, it } from 'vitest';
import { LocalizationUtils } from '@core/localization';

/**
 * An editor shows `readLocalizedValue` in a controlled input and stores each keystroke with
 * `writeLocalizedValue`. A reader that trims takes a typed space away before the next key arrives.
 */
describe('LocalizationUtils.readLocalizedValue while typing', () => {
  const typeInto = (initial: unknown, text: string): string => {
    let value: unknown = initial;
    for (const key of text) {
      const shown = LocalizationUtils.readLocalizedValue(value, 'en');
      value = LocalizationUtils.writeLocalizedValue(value, 'en', shown + key);
    }
    return LocalizationUtils.readLocalizedValue(value, 'en');
  };

  it('keeps every typed space', () => {
    expect(typeInto(null, 'From prototype to live')).toBe('From prototype to live');
    expect(typeInto({ bg: 'Начало' }, ' Two  words ')).toBe(' Two  words ');
  });

  it('keeps new lines typed into a text area', () => {
    expect(typeInto({}, 'One\n\nTwo')).toBe('One\n\nTwo');
  });

  it('still falls back from a blank regional slot to the language', () => {
    expect(LocalizationUtils.readLocalizedValue({ zh: '平静', 'zh-hant': '' }, 'zh-TW')).toBe('平静');
  });

  it('leaves display reads trimmed', () => {
    expect(LocalizationUtils.resolveLabel({ en: '  Home  ' }, 'en')).toBe('Home');
  });
});
