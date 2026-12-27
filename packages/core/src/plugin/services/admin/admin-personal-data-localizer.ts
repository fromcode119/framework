import { StringUtils } from '@core/utils/string-utils';
import { IPersonalDataPolicyRow } from '@core/plugin/services/people/interfaces/personal-data-policy-row.interface';
import { IPersonalDataWordedRow } from '@core/plugin/services/people/interfaces/personal-data-worded-row.interface';

/**
 * The personal data a plugin declares, in the console's language (Settings → Personal data), from that
 * plugin's own dictionary, with the plugin's name as the plugin list words it. Names and fields were sent exactly as declared, in English, so a Bulgarian
 * console listed every dataset in English.
 *
 *   admin.personalData.datasets.<dataset key>     a dataset's name
 *   admin.personalData.fields.<field>             a field's name, shared by every dataset of the plugin
 *
 * Both keys are the declared one as a single segment (`StringUtils.toKeySegment`): `stock-alerts` is
 * `stockAlerts`, `reading text` is `readingText`. A key the dictionary lacks leaves the declared words.
 * The framework's own datasets carry no plugin and are the console's to translate.
 */
export class AdminPersonalDataLocalizer {
  constructor(
    private readonly lookup: (pluginSlug: string, key: string) => string,
    /** A plugin's name as its manifest gives it, for one whose dictionary has no `admin.label`. */
    private readonly manifestName: (pluginSlug: string) => string,
  ) {}

  rows(rows: IPersonalDataPolicyRow[]): IPersonalDataWordedRow[] {
    return rows.map((row) => ({
      ...row,
      pluginLabel: this.lookup(row.pluginSlug, 'admin.label') || this.manifestName(row.pluginSlug),
      label: this.word(row.pluginSlug, 'datasets', row.key) || row.label,
      fieldLabels: row.fields.map((field) => this.word(row.pluginSlug, 'fields', field)),
    }));
  }

  private word(pluginSlug: string, group: string, name: string): string {
    return this.lookup(pluginSlug, `admin.personalData.${group}.${StringUtils.toKeySegment(name)}`);
  }
}
