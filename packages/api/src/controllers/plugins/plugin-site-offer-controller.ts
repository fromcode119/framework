import { Request, Response } from 'express';
import { BaseController, CoercionUtils, Logger, PluginManager, PluginOwners, PluginState, PluginTenantStateService, TenantMode } from '@fromcode119/core';
import { AdminSchemaLocalization } from '@api/services/system/admin-schema-localization';

/**
 * A site's own uploaded plugins: listing them and switching them on or off for that site.
 *
 * Which of the platform's plugins a site has is the platform's decision alone (Sites, per site); a site
 * is never shown a catalogue of the others to pick from.
 */
export class PluginSiteOfferController extends BaseController {
  private logger = new Logger({ namespace: 'plugin-site-offer' });

  constructor(private manager: PluginManager) {
    super();
  }

  /** In a site: its own uploaded plugins, running or not, and whether each is on here. */
  async offered(req: Request, res: Response) {
    const tenantId = String((req as any).tenantId || '').trim();
    if (!TenantMode.isEnabled() || !tenantId) return res.json({ own: [] });

    const enabled = new Set(await this.tenantState().listEnabled(tenantId));
    // Name and description in the console's language, as the installed list shows them.
    const localizer = await AdminSchemaLocalization.forRequest(this.manager, req);
    const describe = (plugin: any) => {
      const manifest = localizer.manifest(plugin.manifest.slug, plugin.manifest);
      return {
        slug: plugin.manifest.slug,
        name: manifest.name,
        description: manifest.description ?? '',
        version: plugin.manifest.version,
        enabledHere: enabled.has(plugin.manifest.slug),
      };
    };
    const own = PluginOwners.ownedBy(tenantId)
      .map((slug) => this.manager.plugins.get(slug))
      .filter(Boolean)
      .map((plugin) => ({
        ...describe(plugin),
        running: PluginState.resolve(plugin!.state) === PluginState.ACTIVE,
        error: plugin!.error ?? '',
        // Placed but waiting for the site admin's approval of what it asks for.
        needsApproval: Boolean(this.manager.consentSummary(plugin!.manifest.slug)?.requiresApproval),
      }));
    res.json({ own });
  }

  /**
   * A site switching ITS OWN uploaded plugin on or off. Every other plugin is the platform's to assign.
   */
  async setForSite(req: Request, res: Response) {
    const tenantId = String((req as any).tenantId || '').trim();
    if (!TenantMode.isEnabled() || !tenantId) return res.status(400).json({ error: 'site_required', message: 'Choose a site first.' });
    const slug = CoercionUtils.toString(req.params.slug);
    const ownHere = PluginOwners.ownerOf(slug) === tenantId;
    if (!ownHere) {
      return res.status(403).json({ error: 'plugin_not_yours', message: `"${slug}" is not this site's own plugin. The platform admin chooses which plugins a site has.` });
    }
    const plugin = this.manager.plugins.get(slug);
    const enabled = CoercionUtils.toBoolean(req.body?.enabled) === true;
    if (enabled && (!plugin || PluginState.resolve(plugin.state) !== PluginState.ACTIVE)) {
      return res.status(409).json({ error: 'plugin_not_available', message: `"${slug}" is not running on the platform right now, so it cannot be switched on for a site.` });
    }
    try {
      if (enabled) await this.tenantState().enable(tenantId, slug);
      else await this.tenantState().disable(tenantId, slug);
      // The plugin's default pages exist for this site from the moment it is switched on, not from the
      // next restart; the pass is idempotent and scoped to the site this request is bound to.
      if (enabled) await this.manager.materializeDefaultPages();
      res.json({ success: true, enabled });
    } catch (err: any) {
      this.logger.error(`Site "${tenantId}" could not switch "${slug}" ${enabled ? 'on' : 'off'}: ${err?.message}`);
      res.status(500).json({ error: 'plugin_not_switched', message: String(err?.message || 'The plugin could not be switched.') });
    }
  }

  /** The same writer the platform's per-site switch uses (`PluginLifecycleController.toggleForTenant`). */
  private tenantState(): PluginTenantStateService {
    return new PluginTenantStateService((this.manager as any).schemaDb ?? this.manager.db);
  }
}
