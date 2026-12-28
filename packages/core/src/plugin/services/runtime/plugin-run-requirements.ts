import { SystemConstants } from '@core/constants/system.constants';
import { IFromcodePlugin } from '@core/interfaces/fromcode-plugin.interface';
import { ExtensionLicenceCheck } from '@core/plugin/licence/extension-licence-check';
import { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';
import { IPluginRunObstacle } from '@core/plugin/services/runtime/interfaces/plugin-run-obstacle.interface';
import { PluginCoreCompatibility } from '@core/plugin/services/runtime/plugin-core-compatibility';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';

/**
 * What a plugin needs of the INSTALLATION before any of it runs — a platform new enough for its build,
 * and, for a copy that was handed over, a key. Neither is a question of approval, and `force` lifts
 * neither: running without them is the defect, not a dependency to override.
 */
export class PluginRunRequirements {
  static readonly CORE_TOO_OLD_TEMPLATE = 'plugin-core-too-old';
  static readonly NEEDS_KEY_TEMPLATE = 'plugin-needs-key';
  private readonly licences: ExtensionLicenceCheck;

  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    /** The core version this installation runs; asked only when a plugin declares a requirement. */
    private readonly coreVersion: () => string | Promise<string>,
    licences?: ExtensionLicenceCheck,
  ) {
    this.licences = licences ?? new ExtensionLicenceCheck(() => this.addresses());
  }

  /** The first thing in the way of running `plugin`, or null when nothing is. */
  async obstacle(plugin: Pick<IFromcodePlugin, 'manifest'>, pluginPath: string | undefined): Promise<IPluginRunObstacle | null> {
    // A build that needs a newer core must never go ACTIVE: its UI bundle would fail to import and take
    // EVERY component of the plugin down with it (plugin auto-update outran the core).
    if (plugin.manifest?.engines?.core) {
      const compatibility = PluginCoreCompatibility.check(plugin.manifest, String(await this.coreVersion()));
      if (!compatibility.ok) {
        return { reason: PluginHeldReason.CORE_TOO_OLD, template: PluginRunRequirements.CORE_TOO_OLD_TEMPLATE, message: PluginCoreCompatibility.message(plugin.manifest.slug, compatibility) };
      }
    }
    return this.missingKey(plugin, pluginPath);
  }

  async missingKey(plugin: Pick<IFromcodePlugin, 'manifest'>, pluginPath: string | undefined): Promise<IPluginRunObstacle | null> {
    const verdict = await this.licences.of(plugin.manifest.slug, String(plugin.manifest.version), pluginPath);
    return verdict.ok ? null : { reason: PluginHeldReason.NEEDS_KEY, template: PluginRunRequirements.NEEDS_KEY_TEMPLATE, message: verdict.message };
  }

  /**
   * Where this installation answers: every active site, else the address in its own settings. Read from
   * the database — plugins register before the api's settings reader is in place.
   */
  private async addresses(): Promise<string[]> {
    const sites = await TenantResolverService.shared(this.db).listActive();
    if (sites.length) return sites.map((site) => site.primaryHost || (site.publicAddress?.host ?? ''));
    const keys = [SystemConstants.META_KEY.FRONTEND_URL, SystemConstants.META_KEY.SITE_URL, SystemConstants.META_KEY.ADMIN_URL];
    const rows = await Promise.all(keys.map((key) => this.db.findOne(SystemConstants.TABLE.META, { key })));
    return rows.map((row) => String(row?.value ?? '')).filter(Boolean);
  }
}
