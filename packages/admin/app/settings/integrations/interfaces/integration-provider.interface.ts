
import { IIntegrationConfigField } from '@/app/settings/integrations/interfaces/integration-config-field.interface';
import { IIntegrationSettingsFile } from '@/app/settings/integrations/interfaces/integration-settings-file.interface';
import { IIntegrationSetupAddress } from '@/app/settings/integrations/interfaces/integration-setup-address.interface';

export interface IIntegrationProvider {
  key: string;
  label: string;
  description?: string;
  fields?: IIntegrationConfigField[];
  setupAddresses?: IIntegrationSetupAddress[];
  settingsFile?: IIntegrationSettingsFile;
  /** The plugin whose dictionary the api translated this provider from; empty = the framework's, worded by the console. */
  dictionary?: string;
}
