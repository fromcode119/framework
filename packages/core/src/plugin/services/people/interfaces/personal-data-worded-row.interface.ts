import { IPersonalDataPolicyRow } from '@core/plugin/services/people/interfaces/personal-data-policy-row.interface';

/** A policy row with its owner's words for it, in the reader's language. */
export interface IPersonalDataWordedRow extends IPersonalDataPolicyRow {
  /** The declaring plugin's name as the plugin list shows it; '' for the platform's own datasets. */
  pluginLabel: string;
  /** One entry per `fields` entry, in the same order; '' where the owner's dictionary has no word for it. */
  fieldLabels: string[];
}
