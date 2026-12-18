
import { IIntegrationProviderDefinition } from '@core/integrations/interfaces/integration-provider-definition.interface';

export interface IIntegrationTypeDefinition <TInstance = any> {
  key: string;
  label: string;
  description?: string;
  defaultProvider: string;
  allowMultipleActiveProviders?: boolean;
  /**
   * Configured once for the whole platform, by the platform admin — never per site. A site cannot list or
   * change it: a site-level entry would be one nothing reads (the platform monitor reads the platform's).
   */
  platformOnly?: boolean;
  /**
   * A workspace a site sold, with none of its own, uses the selling site's configuration of this type. For
   * a service the site provides as part of the plan it sells (the plan meters it), never for one that acts
   * as the workspace (a payment account, a courier, a mail sender): the workspace never sees the
   * configuration, only the instance made from it.
   */
  soldWorkspacesUseSeller?: boolean;
  providers?: IIntegrationProviderDefinition<TInstance>[];
  resolveFromEnv?: () => { provider?: string; config?: Record<string, any> } | null;
}
