import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PersonalDataErasureService, StringUtils } from '@fromcode119/core';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PersonalDataPolicyClient } from '@/lib/settings/personal-data-policy-client';

describe('personal data in the console\'s language', () => {
  afterEach(() => AdminI18n.setLocale('en'));

  const folder = path.resolve(__dirname, '../../../i18n');
  const platform = new PersonalDataErasureService({} as any).listDatasets();

  it('has a word in every language for every dataset and field the platform declares', () => {
    const missing: string[] = [];
    for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.json'))) {
      const words = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')).settings.personalData;
      for (const dataset of platform) {
        if (!words.datasets?.[StringUtils.toKeySegment(dataset.key)]) missing.push(`${file} ${dataset.key}`);
        for (const field of dataset.fields) {
          if (!words.fields?.[StringUtils.toKeySegment(field)]) missing.push(`${file} ${field}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('reads in English exactly as declared', () => {
    const rows = platform.map((dataset) => ({ ...dataset, pluginSlug: 'platform' }));
    const shown = PersonalDataPolicyClient.toDatasets({ datasets: rows });
    expect(shown.map((row) => row.label)).toEqual(platform.map((dataset) => dataset.label));
    expect(shown.map((row) => row.fields)).toEqual(platform.map((dataset) => dataset.fields.map((field) => PersonalDataPolicyClient.fieldLabel(field))));
  });

  it('takes a plugin\'s words from the row and never from the console\'s own dictionary', () => {
    AdminI18n.setLocale('bg');
    const [own, plugin] = PersonalDataPolicyClient.toDatasets({ datasets: [
      { pluginSlug: 'platform', key: 'roles', label: 'Site membership and roles', fields: ['roles'] },
      { pluginSlug: 'shop', key: 'roles', label: 'Роли в магазина', fields: ['roles', 'shoeSize'], fieldLabels: ['роля', ''] },
    ] });
    expect([own.label, own.fields]).toEqual(['Членство в сайта и роли', ['роли']]);
    expect([plugin.label, plugin.fields]).toEqual(['Роли в магазина', ['роля', 'shoe size']]);
  });

  it('names the declaring plugin, and words why a stored choice is not in force', () => {
    AdminI18n.setLocale('bg');
    const [row] = PersonalDataPolicyClient.toDatasets({ datasets: [{
      pluginSlug: 'shop-payments', pluginLabel: 'Плащания', key: 'cards', label: 'Карти', fields: [], source: 'declared', defaultStrategy: 'delete',
      problem: 'English', problems: [{ kind: 'notOffered', strategy: 'retain', text: 'English' }, { kind: 'later', strategy: 'retain', text: 'Unknown kind.' }],
    }] });
    expect(row.provenance).toBe('По подразбиране, обявено от Плащания');
    expect(row.declaredProvenance).toContain('Плащания');
    expect(row.problem).toMatch(/^Запазеният избор „Запазване“ .* Unknown kind\.$/);
  });
});
