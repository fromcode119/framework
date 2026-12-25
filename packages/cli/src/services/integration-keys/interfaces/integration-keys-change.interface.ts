/** What one entry of the keys file will do to the site, ready to send. `fields` name each field and its file, never a value. */
export interface IIntegrationKeysChange {
  type: string;
  provider: string;
  label: string;
  isNew: boolean;
  fields: string[];
  /** Providers of the same integration that stop being used, because it runs one at a time. */
  turnsOff: string[];
  body: Record<string, unknown>;
}
