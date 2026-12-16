import { PluginUpdateApproval } from '@core/plugin/services/installation/plugin-update-approval';
import { PluginVersionHistory } from '@core/plugin/services/installation/plugin-version-history';
import { VersionComparisonService } from '@core/services/version-comparison-service';
import { PluginConsentSet } from '@core/plugin/consent/plugin-consent-set';
import { PluginConsentSummary } from '@core/plugin/consent/plugin-consent-summary';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { IFromcodePlugin } from '@core/interfaces/fromcode-plugin.interface';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { IPluginInstallProgressReporter } from '@core/plugin/interfaces/plugin-install-progress-reporter.interface';
import { IPluginManifest } from '@core/plugin/interfaces/plugin-manifest.interface';
import { IScaffoldPluginInput } from '@core/plugin/services/interfaces/scaffold-plugin-input.interface';
import { IScaffoldPluginResult } from '@core/plugin/services/interfaces/scaffold-plugin-result.interface';
import { ThemeManager } from '@core/theme/theme-manager';
import { ISandboxHostReloadResult } from '@core/plugin/interfaces/sandbox-host-reload-result.interface';
import { IPluginConsentSummary } from '@core/plugin/consent/interfaces/plugin-consent-summary.interface';
import { PluginApprovalGate } from '@core/plugin/services/runtime/plugin-approval-gate';
import { PluginContext } from '@core/plugin/plugin-context';
import { PluginContextFactory } from '@core/plugin/context';
import { PluginManagerExtensions } from '@core/plugin/plugin-manager-extensions';
import { PluginSandboxHostReloadService } from '@core/plugin/services/runtime/plugin-sandbox-host-reload-service';
/**
 * The surface everything else calls the plugin manager THROUGH.
 *
 * Almost every method here is one line, and that is the shape it should be: the manager is a facade
 * over a dozen services, and this is the facade. The value is that callers — the api, the admin,
 * plugins themselves — depend on one stable name each instead of on which service happens to own the
 * behaviour this week.
 *
 * One half of `PluginManager` (`extends PluginManagerExtensions, PluginManagerApi`).
 */
export abstract class PluginManagerApi extends PluginManagerExtensions {
  /**
   * Materialize the default pages of every plugin the CURRENT site runs (call inside that site's
   * tenant scope). This is what gives a newly created site its /shop, /login and friends — the boot
   * pass runs untenanted and cannot write a site's pages.
   */
  async materializeDefaultPages(): Promise<void> { return this.lifecycle.materializeDefaultPagesFinalPass(); }
  /** Every active plugin's seed data, for the site currently in scope. */
  async runPluginSeedsForCurrentSite(): Promise<string[]> { return this.lifecycle.runSeedsForCurrentSite(); }
  /** `approve` is the exact consent list the operator was shown; required when the plugin asks for anything not approved yet. */
  async enable(slug: string, options: { force?: boolean, recursive?: boolean, approve?: readonly string[] } = {}) {
    // Approving the version that waits for approval installs it; the version that runs kept running until now.
    if (options.approve && PluginUpdateApproval.waiting(slug)) return this.installApprovedUpdate(slug, options.approve);
    // A plugin whose code never loaded (its host was mid-restart during a core update, say) is LOADED
    // again first: the rescan registers it and enables it if its saved state is active. Enabling the
    // bare manifest instead used to report it ACTIVE with no collections, and every later rescan then
    // skipped it as already running.
    if (this.plugins.get(slug)?.loadFailed) {
      await this.discoverPlugins();
      if (this.plugins.get(slug)?.state === PluginState.ACTIVE) return;
    }
    const wasActive = this.plugins.get(slug)?.state === PluginState.ACTIVE;
    await this.lifecycle.enable(slug, options);
    if (!wasActive && this.plugins.get(slug)?.state === PluginState.ACTIVE) this.announceReady(slug);
  }
  /**
   * Says `plugins:ready` again, naming the plugin that just came on. Enabling runs `onEnable` only, so a
   * plugin that registers with a peer from `onInit` + `plugins:ready` (PluginPeerRegistration) was never
   * asked again: turning a payment provider off and on left it missing from its parent until a restart.
   */
  private announceReady(slug: string): void {
    const active = [...this.plugins.values()].filter((plugin) => plugin.state === PluginState.ACTIVE).map((plugin) => plugin.manifest.slug);
    this.hooks.emit(PluginManagerApi.PLUGINS_READY_EVENT, { plugins: active, enabled: slug });
  }
  /** The same event as `PluginManager.PLUGINS_READY_EVENT`; the manager extends this class, so it cannot be imported here. */
  static readonly PLUGINS_READY_EVENT = 'plugins:ready';
  abstract discoverPlugins(): Promise<void>;
  /** New files ask for more than was approved: stop and hold the plugin for approval. True when held. */
  async holdIfUnapproved(slug: string, manifest: IPluginManifest): Promise<boolean> { return this.lifecycle.approval.holdIfUnapproved(slug, manifest); }
  /** The version of `slug` that waits for approval before it is installed, or null. */
  waitingUpdate(slug: string): { version: string; missing: string[] } | null {
    const manifest = PluginUpdateApproval.waiting(slug);
    return manifest ? { version: String(manifest.version || ''), missing: PluginConsentSet.missing(manifest, this.plugins.get(slug)?.approvedCapabilities || []) } : null;
  }
  private async installApprovedUpdate(slug: string, approve: readonly string[]): Promise<void> {
    const dir = await this.updateApproval.approve(slug, approve);
    if (!dir) return;
    await this.installPluginDirectory(dir, { enable: this.plugins.get(slug)?.state === PluginState.ACTIVE });
  }
  /**
   * Every version of `slug` this installation can put in place: what the marketplace offers and what was
   * kept here when it was replaced — whichever way it arrived. A marketplace that cannot be reached is
   * reported, not shown as having no versions.
   */
  async versions(slug: string): Promise<{ installed: string | null; marketplace: string[]; marketplaceError: string | null; kept: { version: string; savedAt: string }[] }> {
    let marketplace: string[] = [];
    let marketplaceError: string | null = null;
    try {
      marketplace = [...new Set((await this.marketplace.fetchCatalog()).filter((entry) => entry.slug === slug).map((entry) => String(entry.version)))]
        .sort((a, b) => (VersionComparisonService.isGreater(a, b) ? -1 : VersionComparisonService.isGreater(b, a) ? 1 : 0));
    } catch (error: any) {
      marketplaceError = String(error?.message || error);
    }
    return { installed: this.plugins.get(slug)?.manifest?.version ?? null, marketplace, marketplaceError, kept: await PluginVersionHistory.kept(slug) };
  }
  /** Puts a kept earlier version of `slug` back, through the same install path (and approval) as any version. */
  async installKeptVersion(slug: string, version: string): Promise<void> {
    const enable = this.plugins.get(slug)?.state === PluginState.ACTIVE;
    await PluginVersionHistory.useKept(slug, version, (dir) => this.installPluginDirectory(dir, { enable }));
  }
  /** What the consent dialog shows for an installed plugin — for the version waiting for approval when there is one. */
  consentSummary(slug: string): IPluginConsentSummary | null {
    const plugin = this.plugins.get(slug);
    if (!plugin) return null;
    const waiting = PluginUpdateApproval.waiting(slug);
    if (waiting) return PluginConsentSummary.of(waiting, plugin.approvedCapabilities || []);
    const registered = [...this.registeredCollections.entries()].filter(([, entry]) => entry.pluginSlug === slug).map(([collection]) => collection);
    return PluginApprovalGate.summaryOf(plugin, registered);
  }
  async disable(slug: string, options: { persistState?: boolean } = {}) { return this.lifecycle.disable(slug, options); }
  async delete(slug: string) { return this.lifecycle.delete(slug); }
  async register(plugin: IFromcodePlugin, path?: string) { return this.lifecycle.register(plugin, path); }

  async scaffoldPlugin(input: IScaffoldPluginInput): Promise<IScaffoldPluginResult> {
    return this.scaffold.scaffoldPlugin(input);
  }

    async writeLog(level: string, message: string, pluginSlug?: string, context?: any) {
    await this.registry.writeLog(level, message, pluginSlug, context);
    this.telemetry.notifyOnCriticalLog(level, message, pluginSlug, context).catch((error: any) => {
      this.logger.warn("Email telemetry alert dispatch failed: " + (error?.message || error));
    });
  }

  async sendWeeklyEmailTelemetryDigest(): Promise<void> {
    return this.telemetry.sendWeeklyEmailTelemetryDigest();
  }

  public async sendTestEmailTelemetry(triggeredBy?: { id?: string | number; email?: string; roles?: string[] }): Promise<{ sent: boolean; recipientsCount: number }> {
    return this.telemetry.sendTestEmailTelemetry(triggeredBy);
  }

    async savePluginConfig(slug: string, config: any) {
    await this.runtimeState.savePluginConfig(slug, config);
  }

  /** The current scope's (site's, inside a site request) stored config — never the boot-time manifest copy. */
  async loadPluginConfig(slug: string): Promise<Record<string, any>> {
    return this.runtimeState.loadPluginConfig(slug);
  }

  async saveSandboxConfig(slug: string, config: any): Promise<ISandboxHostReloadResult> {
    await this.runtimeState.saveSandboxConfig(slug, config);
    // An isolated plugin runs in its OWN process — a saved memory/timeout limit only reaches it once
    // that process is restarted on the new settings, or it stays a dead-until-restart control. Whether
    // that means an in-place reload or a scheduled API restart depends on which of the three isolation
    // transitions this save is; `PluginSandboxHostReloadService` is the one place that decides.
    const plugin = this.plugins.get(slug);
    if (!plugin) return { restartRequired: false };
    return new PluginSandboxHostReloadService(this.pluginHosts, this.logger).apply(slug, plugin.manifest as unknown as Record<string, unknown>);
  }

  public getHeadInjections(slug: string): any[] {
    return this.runtimeState.getHeadInjections(slug);
  }

  getCollections() {
    return this.runtimeState.getCollections();
  }

  getCollection(slug: string) {
    return this.runtimeState.getCollection(slug);
  }

  public registerPluginSettings(pluginSlug: string, schema: any): void {
    this.runtimeState.registerPluginSettings(pluginSlug, schema);
  }

  public getPluginSettings(pluginSlug: string): any | undefined {
    return this.runtimeState.getPluginSettings(pluginSlug);
  }

  public getAllPluginSettings(): Map<string, any> {
    return this.runtimeState.getAllPluginSettings();
  }

  public async getPublicFrontendPluginSettings(): Promise<Record<string, Record<string, any>>> {
    return this.query.getPublicFrontendPluginSettings((slug: string) => this.getPluginSettings(slug));
  }

  async installFromZip(filePath: string, pluginsRoot?: string): Promise<IPluginManifest> {
    return this.discovery.installFromZip(filePath);
  }

  async finalizeInstalledPlugin(
    slug: string,
    options: { enable?: boolean; progressReporter?: IPluginInstallProgressReporter } = {},
  ): Promise<void> {
    await this.installation.finalizeInstalledPlugin(slug, options);
  }

  async disableWithError(slug: string, message: string): Promise<void> {
    await this.runtimeState.disableWithError(slug, message);
  }

  /** Another api process stopped this plugin (ProcessSignal.PLUGIN_STOPPED): the same state here, not written again. */
  markStoppedElsewhere(slug: string, message: string): void {
    this.runtimeState.markStopped(slug, message);
  }

  public async getSecuritySummary() {
    return this.adminRuntime.getSecuritySummary();
  }

  /** Returns plugins in topological order based on their dependencies. */
  public getSortedPlugins(pluginsToSort?: ILoadedPlugin[]): ILoadedPlugin[] {
    return this.query.getSortedPlugins(pluginsToSort);
  }

  getRuntimeModules() { return this.adminRuntime.getRuntimeModules(); }
  async getAdminMetadata() {
    return this.adminRuntime.getAdminMetadata(() => this.getSortedPlugins());
  }

  getImportMap() {
    return this.adminRuntime.getImportMap();
  }

  getPlugins(): ILoadedPlugin[] { return Array.from(this.plugins.values()); }
  setAuth(auth: any) { this.auth = auth; }
  /**
   * The API boots the ThemeManager separately (it needs the manager's db) and MUST hand it back before
   * `discoverPlugins()`: plugins read `context.theme` in their onInit (the forms plugin builds its default
   * contact form from the theme's `contactFormDefaults` there). This hand-off was missing for every boot,
   * so `context.theme` was `{}` for every plugin and every theme-declared plugin default was ignored.
   */
  setThemeManager(themeManager: ThemeManager) { this.themeManager = themeManager; }
  setApiHost(host: any) { this.apiHost = host; }

  emit(event: string, payload: any) { 
    this.hooks.emit(event, payload);
  }

  async close() {
    return this.shutdownService.close();
  }

  /**
   * Physical tables belonging to collections declared `system: true` — framework configuration,
   * which is never tenant-scoped regardless of what the table is called.
   *
   * PUBLIC because adoption must ask the same question the boot sweep does. Two copies of "which
   * tables are platform configuration" would eventually disagree, and the disagreement would show
   * up as a table scoped by one path and not the other.
   */
  systemCollectionTables(): Set<string> {
    const tables = new Set<string>();
    for (const [, entry] of this.registeredCollections) {
      const collection: any = entry.collection;
      if (collection?.system !== true) continue;
      for (const name of [collection.tableName, collection.slug]) {
        if (name) tables.add(String(name).toLowerCase());
      }
    }
    return tables;
  }
}
