import { describe, expect, it } from 'vitest';
import { AdminPersonalDataLocalizer } from '@core/plugin/services/admin/admin-personal-data-localizer';

/** Settings → Personal data in the console's language, each row from the dictionary of the plugin that declared it. */
describe('AdminPersonalDataLocalizer', () => {
  const dictionary: Record<string, string> = {
    'shop.admin.label': 'Магазин',
    'shop.admin.personalData.datasets.stockAlerts': 'Известия за наличност',
    'shop.admin.personalData.fields.email': 'имейл',
    'shop.admin.personalData.fields.metadataUserId': 'номер на потребителя',
    'shop.admin.personalData.fields.readingText': 'текст на четенето',
    'other.admin.personalData.datasets.stockAlerts': 'грешен речник',
  };
  const localizer = new AdminPersonalDataLocalizer((plugin, key) => dictionary[`${plugin}.${key}`] || '', (plugin) => (plugin === 'bare' ? 'Bare Suite' : ''));
  const row = (over: Record<string, unknown>) => ({
    id: 'shop:stock-alerts', pluginSlug: 'shop', key: 'stock-alerts', label: 'Back-in-stock alerts', fields: ['email'],
    strategies: ['delete'], defaultStrategy: 'delete', strategy: 'delete', ...over,
  }) as any;

  it('names a dataset and its fields from its own plugin, whatever characters the declared names hold', () => {
    const [worded] = localizer.rows([row({ fields: ['email', 'metadata.userId', 'reading text'] })]);
    expect(worded.label).toBe('Известия за наличност');
    expect(worded.fieldLabels).toEqual(['имейл', 'номер на потребителя', 'текст на четенето']);
  });

  it('names the plugin as the plugin list does: its dictionary, else its manifest, and nothing for the platform', () => {
    const rows = localizer.rows([row({}), row({ pluginSlug: 'bare' }), row({ pluginSlug: 'platform' })]);
    expect(rows.map((worded) => worded.pluginLabel)).toEqual(['Магазин', 'Bare Suite', '']);
  });

  it('keeps the declared name, and leaves a field without a word empty, where the dictionary has none', () => {
    const [worded] = localizer.rows([row({ key: 'carts', label: 'Shopping carts', fields: ['email', 'phone'] })]);
    expect(worded.label).toBe('Shopping carts');
    expect(worded.fields).toEqual(['email', 'phone']);
    expect(worded.fieldLabels).toEqual(['имейл', '']);
  });
});
