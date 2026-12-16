/** A provider's JSON file that fills several fields at once; read in the browser, never uploaded. */
export interface IIntegrationSettingsFile {
  label: string;
  accept: string[];
  /** Config field name -> where its value sits in the file, dot separated. */
  values: Record<string, string>;
}
