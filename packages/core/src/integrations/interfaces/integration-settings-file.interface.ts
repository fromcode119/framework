/**
 * A JSON file the provider's own dashboard hands out that holds several of the provider's values at once.
 * The admin reads it in the browser and fills those fields; the file itself is never uploaded or stored.
 */
export interface IIntegrationSettingsFile {
  label: string;
  accept: string[];
  /** Config field name -> where its value sits in the file, dot separated (`web.client_id`). */
  values: Record<string, string>;
}
