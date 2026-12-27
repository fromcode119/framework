/** What a dataset did, in the shape a data-protection plugin's fulfilment report expects. */
export interface IPersonalDataRowsResult {
  strategy: string;
  erased: number;
  anonymised: number;
  retained: number;
  remaining: number;
  /** Why records were kept, in English, for the evidence record. */
  retainedReason?: string;
  /** The same for a screen: a key under `admin.personalData.reasons` in the plugin's own dictionary. */
  retainedNote?: { key: string; vars?: Record<string, string | number> };
}
