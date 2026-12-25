import { IIntegrationKeysEntry } from '@cli/services/integration-keys/interfaces/integration-keys-entry.interface';

/** `integrations.json`: the integrations of ONE site, described without a single secret in it. */
export interface IIntegrationKeysFile {
  /** The platform's address. */
  api: string;
  /** The site's id or host. Absent for a key bound to one site. */
  site?: string;
  /** The file holding the API token, when it is not in the environment. */
  apiKeyFile?: string;
  integrations: IIntegrationKeysEntry[];
}
