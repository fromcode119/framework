import { IIntegrationSettingsFile } from '@core/integrations/interfaces/integration-settings-file.interface';
import { IIntegrationSetupAddress } from '@core/integrations/interfaces/integration-setup-address.interface';

import { Logger } from '@core/logging';
import { IIntegrationConfigField } from '@core/integrations/interfaces/integration-config-field.interface';

export interface IIntegrationProviderDefinition <TInstance = any> {
  key: string;
  label: string;
  description?: string;
  fields?: IIntegrationConfigField[];
  /** Site addresses to register with the provider (see {@link IIntegrationSetupAddress}). */
  setupAddresses?: IIntegrationSetupAddress[];
  /** A file from the provider's dashboard that fills several fields at once. */
  settingsFile?: IIntegrationSettingsFile;
  create: (config: Record<string, any>, context?: { projectRoot?: string; logger?: Logger }) => TInstance | Promise<TInstance>;
  normalizeConfig?: (config: Record<string, any>) => Record<string, any>;
  /**
   * The namespace of the plugin that registered this provider — stamped by the framework at
   * registration, never taken from a request. Stored on every saved provider entry so a consumer
   * (logistics resolving its courier plugin) knows where the provider's plugin lives.
   */
  namespace?: string;
  /** The plugin slug that registered this provider ('' = the framework) — stamped by the registry, never by the plugin. */
  registeredBy?: string;
  /**
   * The plugin whose admin dictionary words this provider, when a plugin registers it on another's behalf
   * (logistics registers each courier plugin's settings, finance each payment plugin's). Defaults to
   * `registeredBy`. It only chooses where the provider's labels are translated from.
   */
  dictionary?: string;
}
