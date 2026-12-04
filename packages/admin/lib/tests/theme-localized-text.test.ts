import { describe, expect, it } from 'vitest';
import { ThemeLocalizedText } from '@/lib/theme-localized-text';

describe('ThemeLocalizedText', () => {
  it('shows a plain string as the default-language text only', () => {
    expect(ThemeLocalizedText.read('Start', 'en', 'en')).toBe('Start');
    expect(ThemeLocalizedText.read('Start', 'nl', 'en')).toBe('');
  });

  it('reads one language out of a locale map', () => {
    const stored = '{"en":"Start","nl":"Begin"}';
    expect(ThemeLocalizedText.read(stored, 'nl', 'en')).toBe('Begin');
    expect(ThemeLocalizedText.read(stored, 'de', 'en')).toBe('');
  });

  it('keeps a plain string while only the default language has text', () => {
    expect(ThemeLocalizedText.write('', 'en', 'Start', 'en')).toBe('Start');
  });

  it('promotes a plain string to a map when another language is added', () => {
    const next = ThemeLocalizedText.write('Start', 'nl', 'Begin', 'en');
    expect(JSON.parse(next)).toEqual({ en: 'Start', nl: 'Begin' });
  });

  it('drops a cleared language and stores nothing when all are empty', () => {
    expect(ThemeLocalizedText.write('{"en":"Start","nl":"Begin"}', 'nl', '', 'en')).toBe('Start');
    expect(ThemeLocalizedText.write('Start', 'en', '', 'en')).toBe('');
  });
});
