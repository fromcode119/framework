import { Request, Response } from 'express';
import fs from 'fs';
import { BaseController, PluginManager, Logger, CoercionUtils, PlatformWorkGate, PluginHealthReportService, PluginRegistryHealth, PluginState, PluginTenantAccess, SystemConstants, TenantMode } from '@fromcode119/core';
import { PluginInstallOperationService } from '@api/services/plugin-install-operation-service';
import { PluginBatchUpdateOperation } from '@api/services/plugin-batch-update-operation';
import { PluginMarketplaceInstallOperation } from '@api/services/plugin-marketplace-install-operation';
import { PluginUpdateQueue } from '@api/services/plugin-update-queue';
import { PluginHealthSupport } from '@api/controllers/plugins/plugin-health-support';
import { PluginArchiveSupport } from '@api/controllers/plugins/plugin-archive-support';
import { AdminSchemaLocalization } from '@api/services/system/admin-schema-localization';
import { PluginsChangedSignal } from '@api/services/plugins-changed-signal';

export class PluginController extends BaseController {

  /** Newest lines only — the detail page shows a tail, not the whole ledger. */
  private static readonly LOG_PAGE_SIZE = 100;

  private logger = new Logger({ namespace: 'plugin-controller' });
  private operations = PluginInstallOperationService.getInstance();
  private archiveSupport: PluginArchiveSupport;

  constructor(private manager: PluginManager) {
    super();
    this.archiveSupport = new PluginArchiveSupport(manager);
  }

  async list(req: Request, res: Response) {
    // TWO AXES, reported separately and never collapsed into one word.
    //
    //   state             — the PLATFORM axis: installed, loadable, healthy, not held. Only an
    //                       operator with platform access can change it.
    //   enabledForTenant  — the TENANT axis: does the site currently open in the admin run it.
    //
    // Collapsing them would make "held for an integrity failure" indistinguishable from "this
    // customer does not pay for it", which are opposite problems with opposite fixes.
    const tenantId = String((req as any).tenantId || '').trim();
    const enabledSlugs = TenantMode.isEnabled() && tenantId
      ? PluginTenantAccess.enabledSlugsFor(tenantId)
      : null;

    // A tenant is isolated from every other tenant, platform admin included. Whoever is asking,
    // once a site is bound to the request, the list is that site's assignment and nothing wider —
    // twenty-five installed products, several of them other customers', is exactly the inventory a
    // request scoped to one site must not be able to read off a shared box. The platform's full
    // catalogue is still there; it is answered in PLATFORM scope (no tenant bound), where an
    // operator steps out to decide what each site gets.
    /**
     * Bundled extensions are NOT on this list.
     *
     * They ship inside the image as framework surface — always active, not installable, not
     * removable — so listing them here presented the framework's own screens as somebody's plugin,
     * counted them in "1 total / 1 active", and offered an enable toggle and a delete button that
     * the lifecycle refuses. A control that cannot do what it says is worse than no control.
     *
     * The admin METADATA endpoint still carries them, which is what puts their screens in the
     * navigation; this endpoint answers "what did an operator install", and the answer excludes
     * what came with the framework.
     */
    const visible = this.manager.getSortedPlugins()
      .filter((p) => p.manifest?.bundled !== true)
      .filter((p) => !enabledSlugs || enabledSlugs.has(p.manifest.slug));

    // Name and description in the console's language, from each plugin's own dictionary.
    const localizer = await AdminSchemaLocalization.forRequest(this.manager, req);
    res.json(visible.map(p => ({
      manifest: localizer.manifest(p.manifest.slug, p.manifest),
      state: p.state,
      path: p.path,
      error: p.error,
      approvedCapabilities: p.approvedCapabilities,
      healthStatus: p.healthStatus || PluginRegistryHealth.HEALTHY,
      heldReason: p.heldReason, heldDetail: tenantId ? undefined : p.heldDetail,
      // A newer version that asks for more than was approved waits here; the one above keeps running.
      waitingUpdate: this.manager.waitingUpdate(p.manifest.slug),
      multiTenant: TenantMode.isEnabled(),
      // `null` on a single-tenant deployment: not "false", because there is no per-site axis there
      // and a false would render a switch that means nothing.
      enabledForTenant: enabledSlugs ? enabledSlugs.has(p.manifest.slug) : null,
      // T5: WHERE the plugin's code runs. `isolated` = its own process (pid when up); `shared` = the
      // api process, with the reason the plugin declared for staying there.
      isolation: p.isSandboxed ? 'isolated' : 'shared',
      isolationReason: PluginController.isolationReason(p),
      isolationPid: p.isSandboxed ? ((this.manager as any).pluginHosts?.get(p.manifest.slug)?.pid ?? null) : null,
    })));
  }

  /** The reason a plugin declared for running in the api process, or the platform default when it declared none. */
  private static isolationReason(p: { isSandboxed?: boolean; manifest: { sandbox?: unknown } }): string | null {
    if (p.isSandboxed) return null;
    const sandbox = p.manifest.sandbox;
    if (sandbox && typeof sandbox === 'object' && typeof (sandbox as { reason?: unknown }).reason === 'string') return String((sandbox as { reason: string }).reason);
    if (sandbox === false || (sandbox && typeof sandbox === 'object' && (sandbox as { enabled?: unknown }).enabled === false)) return 'The plugin declares sandbox: false.';
    return 'The platform default is "shared" (Settings → Infrastructure → Plugin Isolation).';
  }

  /**
   * The plugins THIS SITE runs, for the surfaces that have to load their UI.
   *
   * Filtered on the same axis as `list` and `health`, and for a sharper reason than either: this
   * payload carries each plugin's declared CAPABILITIES and its head injections, so unfiltered it
   * told a site not merely which other customers' products exist on the box but what each one is
   * permitted to do. It is also the widest-reaching of the three — every admin and storefront
   * surface asks it on load, so it is the one most likely to be read by something that is not a
   * person.
   *
   * A site loading another site's plugin UI would be wrong even if none of that were sensitive:
   * the bundle would have nothing to talk to.
   */
  async active(req: Request, res: Response) {
    const tenantId = String((req as any).tenantId || '').trim();
    const enabledSlugs = TenantMode.isEnabled() && tenantId
      ? PluginTenantAccess.enabledSlugsFor(tenantId)
      : null;

    const activePlugins = this.manager.getSortedPlugins(
      this.manager.getPlugins()
        .filter(p => p.state === PluginState.ACTIVE)
        .filter(p => !enabledSlugs || enabledSlugs.has(p.manifest.slug))
    ).map(p => ({
        slug: p.manifest.slug,
        version: p.manifest.version,
        name: p.manifest.name,
        capabilities: p.manifest.capabilities,
        ui: {
          ...(p.manifest.ui || {}),
          headInjections: this.manager.getHeadInjections(p.manifest.slug)
        }
      }));
    res.json(activePlugins);
  }

  /**
   * The health of the plugins THIS SITE runs.
   *
   * A site on this platform behaves like its own installation, so it has a Health screen — but the
   * registry behind it is the shared container's, and reporting it whole would hand one customer
   * every other customer's plugin slugs, held reasons, load errors and requested capabilities. That
   * is a richer disclosure than the plugin list itself, which is why it is filtered on the same axis
   * and by the same rule: once a site is bound to the request, the answer is that site's assignment,
   * whoever is asking.
   *
   * PLATFORM scope still reports the whole registry. That is the screen an operator uses to see a
   * plugin that is held or failing for everyone, and it is the only place that question is asked.
   */
  async health(req: Request, res: Response) {
    const tenantId = String((req as any).tenantId || '').trim();
    const enabledSlugs = TenantMode.isEnabled() && tenantId
      ? PluginTenantAccess.enabledSlugsFor(tenantId)
      : null;

    const report = PluginHealthReportService.buildReport(
      this.manager.getPlugins()
        .filter((p) => !enabledSlugs || enabledSlugs.has(p.manifest.slug))
        .map((p) => ({ ...PluginHealthSupport.toHealthInput(p), ...(tenantId ? { heldDetail: undefined } : {}) })),
    );
    res.json(report);
  }

  async getConfig(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    const plugin = this.manager.getPlugins().find(p => p.manifest.slug === slug);
    if (!plugin) return res.status(404).json({ error: 'Plugin not found' });
    // The current site's stored config, not the process-wide manifest copy (the platform's).
    res.json(await this.manager.loadPluginConfig(plugin.manifest.slug));
  }

  async saveConfig(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    try {
      await this.manager.savePluginConfig(slug, req.body);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }

  async saveSandboxConfig(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    try {
      // The write throwing is a real 500; whether the RUNNING plugin picked up the change (still
      // pending a restart, or reloaded-but-failed-to-boot) is a non-fatal outcome reported alongside success.
      const result = await PluginsChangedSignal.around<Record<string, unknown>>(slug, () => (this.manager as any).saveSandboxConfig(slug, req.body));
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }

  async marketplace(req: Request, res: Response) {
    try {
      const plugins = await this.manager.marketplace.fetchCatalog();
      res.json({ plugins, source: await this.manager.marketplace.source() });
    } catch (err: any) {
      this.logger.error(`Marketplace error: ${err.message}`);
      res.status(503).json({
        error: 'Marketplace currently unavailable.',
        message: err.message
      });
    }
  }

  async install(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    const requestedVersion = CoercionUtils.toString(req.query?.version);
    this.logger.info(`Installation request received for plugin: ${slug}`);

    try {
      const marketplacePlugin = await this.manager.marketplace.getPluginInfo(slug, requestedVersion);
      if (!marketplacePlugin) {
        return res.status(404).json({ error: `Plugin "${slug}"${requestedVersion ? ` v${requestedVersion}` : ''} not found in marketplace.` });
      }

      const operation = await PlatformWorkGate.platformUpdating()
        ? await new PluginUpdateQueue((this.manager as any).db).add(slug, requestedVersion || String(marketplacePlugin.version))
        : PluginMarketplaceInstallOperation.start(this.manager, slug, requestedVersion);

      res.status(202).json({
        success: true,
        operationId: operation.id,
        dependencies: Object.keys(marketplacePlugin.dependencies || {}),
      });
    } catch (err: any) {
      this.logger.error(`Failed to install plugin ${slug}: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Batch update: every installed plugin with a newer marketplace version, ONE operation, ONE API
   * restart at the end (the per-plugin install path restarts per replace — N updates cost N
   * restarts, which is exactly what this endpoint exists to avoid).
   */
  async updateAll(_req: Request, res: Response) {
    try {
      if (await PlatformWorkGate.platformUpdating()) {
        const queued = await new PluginUpdateQueue((this.manager as any).db).add(PluginUpdateQueue.ALL);
        return res.status(202).json({ success: true, operationId: queued.id });
      }
      const running = await this.operations.runningBatch(); // pressed in another browser, or the hourly check
      if (running) return res.status(202).json({ success: true, operationId: running.id });
      const { operation, outcome } = PluginBatchUpdateOperation.start(this.manager, 'marketplace update-all');
      outcome.catch(() => undefined); // the operation carries the failure to the console
      res.status(202).json({ success: true, operationId: operation.id });
    } catch (err: any) {
      this.logger.error(`Failed to start batch plugin update: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  }

  async installOperation(req: Request, res: Response) {
    const id = CoercionUtils.toString(req.params.operationId);
    const operation = (await this.operations.get(id)) ?? (await new PluginUpdateQueue((this.manager as any).db).waiting(id));
    if (!operation) {
      return res.status(404).json({ error: 'Plugin install operation not found.' });
    }

    res.json({ success: true, operation });
  }

  /**
   * Recent log lines for one plugin.
   *
   * This was written against an API the manager does not have: `systemLogs` is a static
   * MEMBER of the schema class, so `require('@fromcode119/database').systemLogs` was `undefined` and
   * every request 500'd with "Cannot read properties of undefined (reading 'pluginSlug')" — which is
   * why the plugin detail page could never show logs. It now reads the table the same way every other
   * system controller does. Framework internals use the raw manager, so the column is snake_case here.
   */
  async logs(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params?.slug);
    if (!slug) {
      return res.status(400).json({ error: 'Plugin slug is required.' });
    }

    try {
      const db = (this.manager as any).db;
      const logs = await db.find(SystemConstants.TABLE.LOGS, {
        where: { plugin_slug: slug },
        orderBy: { timestamp: 'desc' },
        limit: PluginController.LOG_PAGE_SIZE,
      });
      res.json(Array.isArray(logs) ? logs : []);
    } catch (err: any) {
      this.logger?.error?.(`Failed to read logs for plugin "${slug}": ${err?.message}`);
      res.status(500).json({ error: err?.message ?? 'Failed to read plugin logs.' });
    }
  }

  async serveAssets(req: Request, res: Response) {
    return this.archiveSupport.serveAssets(req, res);
  }
}
