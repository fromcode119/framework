import { CoreServices, IResolvedPluginDefaultPageContract, PluginTenantAccess, RequestContextUtils, ThemeManager } from '@fromcode119/core';

/** The default pages of the site the request stands in, as its theme places them. */
export class SitePageContracts {
  constructor(private readonly themeManager: ThemeManager) {}

  /**
   * Only the contracts of plugins THIS site runs, the same rule the materializer applies. Every
   * globally active plugin's contract used to apply on every site, so a blank `/shop` on a site
   * without the shop plugin would take that plugin's design (whose bundle the site never loads) and
   * the contract fallback could route a path to a plugin the site does not have.
   */
  async resolve(): Promise<IResolvedPluginDefaultPageContract[]> {
    const overrides = await this.themeManager.getActiveThemeDefaultPageContractOverrides();
    const contracts = CoreServices.getInstance().defaultPageContractResolution.resolveAll({ overrides });
    const tenantId = RequestContextUtils.getTenantId();
    if (!tenantId) return contracts;
    await PluginTenantAccess.warm(tenantId);
    return contracts.filter((contract: IResolvedPluginDefaultPageContract) => PluginTenantAccess.isEnabledForCurrentTenant(contract.pluginSlug));
  }
}
