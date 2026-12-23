import { IPersonalDataPolicyRow } from '@core/plugin/services/people/interfaces/personal-data-policy-row.interface';

/** A policy row with its owner's words for it, in the reader's language. */
export interface IPersonalDataWordedRow extends IPersonalDataPolicyRow {
  /** One entry per `fields` entry, in the same order; '' where the owner's dictionary has no word for it. */
  fieldLabels: string[];
}
