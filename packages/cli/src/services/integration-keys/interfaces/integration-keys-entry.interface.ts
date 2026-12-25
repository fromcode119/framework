import { IIntegrationKeysSource } from '@cli/services/integration-keys/interfaces/integration-keys-source.interface';

/** One provider of one integration, and what goes in each of its fields. */
export interface IIntegrationKeysEntry {
  type: string;
  provider: string;
  /** Tells two saved entries of the same provider apart; also the name a new entry gets. */
  name?: string;
  /** A plain value for a field that is not secret, else the place to read it from. */
  values: Record<string, string | number | boolean | IIntegrationKeysSource>;
}
