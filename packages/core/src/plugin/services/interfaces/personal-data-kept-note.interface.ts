/** Why records were kept, as a key in the declaring owner's dictionary: `admin.personalData.reasons.<key>`. */
export interface IPersonalDataKeptNote {
  key: string;
  vars?: Record<string, string | number>;
}
