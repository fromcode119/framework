/** What one entry of the keys file will do to the site, ready to send. `fields` names, never values. */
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
