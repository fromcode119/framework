import fs from 'fs';
import path from 'path';
import { IDatabaseManager } from '@fromcode119/database';
import {
  AuditOutcome, BackupCatalogService, BackupService, CoercionUtils, PluginManager, PluginState, PluginTenantStateService, SystemConstants,
  TenantAdoptionService, TenantArchiveLayout, TenantColumnPreparer, TenantArchiveManifest, TenantArchiveReader, TenantArchiveSource, TenantArchiveWriter, TenantEnvironment, TenantEraser, TenantIdentity,
  TenantImportExecutor, TenantImportIdentity, TenantImportPlan, TenantImportPlanner, TenantImportResult, TenantMembershipService, TenantMode, TenantRecord,
  TenantRegistryService, TenantResolverService, TenantTableCatalog, TenantTableDescriptor, TenantThemeAccess, TenantThemeStateService, ThemeManager,
  PluginTenantAccess, RequestContextUtils, AppearanceManager, Logger, TenantKind, TenantKindPreset, TenantKindPresets, StringUtils, StorefrontPagesCollection,
  AccountDirectory, PlatformCountryUtils,
} from '@fromcode119/core';
import { SystemBackupRepository } from '@api/repositories/system-backup-repository';
import { GatewayReloadClient } from '@api/services/tenants/gateway-reload-client';
import { TenantSummary } from '@api/services/tenants/tenant-summary';
import { SiteSupport } from '@api/services/tenants/site-support';
import { TenantSignupWorkspace } from '@api/services/tenants/tenant-signup-workspace';

/**
 * Everything the Sites admin can do to a tenant, in one place, on the OWNER connection.
 *
 * The owner (`schemaDb`) is deliberate: exports and deletes read and write across a whole tenant
 * under `withTenant`, imports insert rows carrying explicit ids and advance sequences, adoption
 * stamps every table. The request connection (`fromcode_app`) is the wrong actor for all of that —
 * and every one of these is already behind `PlatformAdminGuard`.
 *
 * Every operation that changes what exists is recorded in the backup audit table, with the actor.
 */
import { TenantLookup } from '@api/services/tenants/tenant-lookup';
import { TenantMembersService } from '@api/services/tenants/tenant-members-service';
import { TenantPagesService } from '@api/services/tenants/tenant-pages-service';
import { TenantIdAdmin } from '@api/services/tenants/tenant-id-admin';
import { CurrentDeploymentSite } from '@api/services/tenants/current-deployment-site';
import { TenantSiteTables } from '@api/services/tenants/tenant-site-tables';
import { McpTokenService } from '@api/controllers/mcp/mcp-token-service';
import { McpTokenStore } from '@api/controllers/mcp/mcp-token-store';

export class TenantAdminService extends TenantIdAdmin {


  constructor(
    manager: PluginManager,
    themeManager: ThemeManager,
    uploadsDir: string,
  ) {
    super();
    this.manager = manager;
    this.themeManager = themeManager;
    this.uploadsDir = uploadsDir;
    this.db = ((manager as any).schemaDb ?? manager.db) as IDatabaseManager;
    this.registry = new TenantRegistryService(this.db, TenantResolverService.shared(manager.db));
    this.memberships = new TenantMembershipService(this.db);
    this.catalog = new BackupCatalogService();
    this.audit = new SystemBackupRepository(manager.db);
    this.appearances = new AppearanceManager(new Logger({ namespace: 'appearance' }));
    // Assigned HERE, like every other declared field. It carried its own initialiser before the
    // split; moved onto the state base as `declare` that initialiser stopped running, so every
    // `this.gateway.notify()` — after creating, importing, renaming or deleting a site — threw
    // instead of reloading the platform gateway's host map.
    this.gateway = new GatewayReloadClient();
    this.lookup = new TenantLookup(this.registry);
    this.membersService = new TenantMembersService(this.db, this.memberships, this.lookup);
    this.pagesService = new TenantPagesService(this.db, manager, themeManager, this.lookup);
  }

  get multiTenant(): boolean {
    return TenantMode.isEnabled();
  }

  /** Whether this database can keep sites apart at all — false on a single-site install. */
  get sitesSupported(): boolean {
    return SiteSupport.supported;
  }

  async siteCount(): Promise<number> {
    return this.registry.count();
  }

  async list(): Promise<TenantSummary[]> {
    const tenants = await this.registry.list();
    return Promise.all(tenants.map((tenant) => this.summarize(tenant)));
  }

  async get(id: string): Promise<TenantSummary> {
    const tenant = await this.requireTenant(id);
    return this.summarize(tenant);
  }

  /** `ownerAccountId`: the account `adminEmail` means, when the caller already knows it (a sign-up). Never taken from a request body. */
  async create(input: Record<string, unknown>, actor: Record<string, unknown>, ownerAccountId = '', sellerId = ''): Promise<TenantSummary> {
    SiteSupport.assert();
    // A tenant may start from a preset an installed appearance declares (its plugins, locked to that
    // appearance; a sold site also its theme); anything passed explicitly wins. Validated BEFORE the row exists.
    const presetId = CoercionUtils.toString(input.preset);
    const preset = presetId ? TenantKindPresets.find(this.presets(), presetId) : undefined;
    if (presetId && !preset) throw new Error(`Unknown workspace preset "${presetId}".`);
    const kind = TenantKind.parse(input.kind);
    if (preset && kind && preset.kind !== kind) throw new Error(`The "${preset.id}" preset creates a ${preset.kind.value}, not a ${kind.value}.`);
    // A workspace's appearance goes on the row (its kind lock); a site's is the per-site setting written below.
    const identity = TenantIdentity.from({ ...input, appearance: input.appearance ?? (preset?.kind.isWorkspace ? preset.appearance : undefined) });
    if (identity.kind.isWorkspace) this.assertAppearanceInstalled(identity.appearance);
    const requested = TenantAdminService.slugs(input.plugins);
    const plugins = requested.length ? requested : [...(preset?.plugins ?? [])];
    this.assertPluginsInstalled(plugins);
    const theme = CoercionUtils.toString(input.theme) || (preset?.theme ?? '');
    if (preset?.theme && !this.installed().themes.some((entry) => entry.slug === theme)) throw new Error(`Theme "${theme}" of the "${preset.id}" preset is not installed on this platform.`);
    if (identity.kind.isWorkspace && theme) throw new Error('A workspace has no storefront, so it takes no theme.');
    const adminEmail = CoercionUtils.toKey(input.adminEmail);
    // Checked before the row exists: a refusal after it left a half-made site that blocked its own slug.
    // A caller that names the account already holds it (a sign-up), and a site's own account is not found
    // by its address outside that site.
    if (adminEmail && !ownerAccountId && !(await AccountDirectory.findByEmail(this.db, adminEmail))) {
      throw new Error(`No account with email "${adminEmail}" exists on this platform. Create the account first.`);
    }

    // A single-site deployment becomes its own first site in the same click — otherwise its content,
    // owned by nobody, would vanish the moment sites turn on. See CurrentDeploymentSite.
    const adopted = await this.adoptCurrentDeployment(identity, actor);

    const tenant = await this.registry.create(identity);
    const pluginState = new PluginTenantStateService(this.db);
    for (const slug of plugins) await pluginState.enable(tenant.id, slug);
    if (theme) await new TenantThemeStateService(this.db).activate(tenant.id, theme);
    if (adminEmail) await this.addMember(tenant.id, adminEmail, ['admin'], ownerAccountId);
    // A site made from a preset wears that preset's console, set the way the platform sets a site's look.
    if (preset?.kind.isSite) await this.applySiteAppearance(tenant.id, preset.appearance);
    // A site another site sold starts in that site's country and languages, so its theme seeds the right market.
    if (preset?.kind.isSite && sellerId) await this.inheritLocale(tenant.id, sellerId);
    // A NEW site gets the theme's initial content, its plugins' seed data and their default pages; a
    // workspace (its domain serves the console) gets the seed data only. Later rebuilds only add what is missing.
    const pagesOutcome = await this.materializePages(tenant.id, { seedTheme: true });
    await this.record('tenant.create', tenant.slug, actor, { id: tenant.id, kind: tenant.kind.value, appearance: tenant.appearance, hosts: tenant.hosts(), plugins, theme, preset: preset?.id ?? null });
    await this.gateway.notify();
    const summary = await this.summarize(tenant);
    // The seed's outcome rides on the answer: a failed or skipped seed used to leave a site with no home
    // page and nothing anywhere saying why.
    return summary.withCreation(pagesOutcome, adopted);
  }

  /**
   * What the next "New site" will do first, for the form to say so: the site this deployment becomes,
   * or null when there is nothing to keep (sites are already on, or the deployment holds no content).
   */
  async currentDeployment(prepare = false): Promise<Record<string, unknown> | null> {
    if (!SiteSupport.supported || TenantMode.isEnabled() || (await this.registry.count()) > 0) return null;
    // Only the request that adopts adds a missing site column; asking what would happen changes nothing.
    const tables = prepare ? await this.siteTables() : await this.tenantTableCatalog().byColumn();
    return new CurrentDeploymentSite(this.db).identity(tables);
  }

  /** Adopting also binds the deployment's API tokens: they meant this site, the only one, and unbound they are refused. */
  async adopt(identityInput: Record<string, unknown>, actor: Record<string, unknown>): Promise<unknown> {
    const outcome = (await super.adopt(identityInput, actor)) as { tenant: { id: string } };
    await new McpTokenService(new McpTokenStore(this.db)).bindUnboundTo(outcome.tenant.id);
    return outcome;
  }

  /** The tables a site's rows live in before sites are on: those carrying the site column. */
  private siteTables() {
    return TenantSiteTables.byColumn(this.db, this.manager.systemCollectionTables(), this.tenantTableCatalog());
  }

  private async adoptCurrentDeployment(next: TenantIdentity, actor: Record<string, unknown>): Promise<{ slug: string; primaryHost: string } | null> {
    if (next.kind.isWorkspace) return null;
    const current = await this.currentDeployment(true);
    if (!current) return null;
    const identity = TenantIdentity.from(current);
    if (identity.hosts.some((host) => next.hosts.includes(host))) {
      throw new Error(`"${identity.primaryHost}" is this deployment's own storefront and becomes its first site, so the new site must use other hosts.`);
    }
    if (identity.slug === next.slug || identity.id === next.id) {
      throw new Error(`"${identity.slug}" is taken by this deployment's own storefront, which becomes its first site. Choose another name for the new site.`);
    }
    await this.adopt(current, actor);
    return { slug: identity.slug, primaryHost: identity.primaryHost };
  }

  /** The preset an installed appearance declares under this id, or undefined. */
  preset(id: string): TenantKindPreset | undefined {
    return TenantKindPresets.find(this.presets(), id);
  }

  /** The workspace presets on offer: one per installed appearance that declares a `workspace` block. */
  protected presets(): TenantKindPreset[] {
    return TenantKindPresets.fromAppearances(this.appearances.list());
  }

  private assertAppearanceInstalled(appearance: string): void {
    if (!appearance) return;
    const installed = this.appearances.list().map((entry) => entry.slug);
    if (!installed.includes(appearance)) throw new Error(`Appearance "${appearance}" is not installed on this platform (installed: ${installed.join(', ') || 'none'}).`);
  }

  private assertPluginsInstalled(plugins: string[]): void {
    const installed = new Set(this.installed().plugins.map((plugin) => plugin.slug));
    const missing = plugins.filter((slug) => !installed.has(slug));
    if (missing.length) throw new Error(`Plugin(s) not installed on this platform: ${missing.join(', ')}.`);
  }

  /**
   * Changes a site. Theme and plugin choices are applied here, not only at creation.
   *
   * They live in their own tables rather than on the tenant row, so `registry.update` cannot carry
   * them — which is why they were settable when a site was created and never afterwards. The same
   * services and the same validation `create` uses are reused, so the two paths cannot drift into
   * disagreeing about what a valid choice is.
   *
   * Both keys are OPTIONAL and absent means "leave alone": a patch that only renames a host must not
   * read as "this site now has no plugins".
   */
  async update(id: string, patch: Record<string, unknown>, actor: Record<string, unknown>): Promise<TenantSummary> {
    const current = await this.requireTenant(id);
    if (patch.appearance !== undefined && current.isWorkspace) this.assertAppearanceInstalled(CoercionUtils.toKey(patch.appearance));

    const { theme, plugins, signupWorkspace, ...row } = patch;
    // Sign-up creating workspaces is a SITE's option (a workspace has no storefront to sign up on).
    // Parsed before anything is written, so a refused value changes nothing.
    const signup = signupWorkspace === undefined ? undefined : TenantSignupWorkspace.parse(signupWorkspace, this.presets());
    if (signup?.enabled && current.isWorkspace) throw new Error('A workspace has no storefront to sign up on, so sign-up cannot create workspaces there.');
    // A SITE's appearance is the per-site `admin_appearance` SETTING, not a column on the tenant
    // row — `TenantIdentity.appearanceFor` refuses to store one there for a site, because that
    // column is the workspace's kind lock. So it is split out of the row and written as the setting.
    //
    // It is assigned HERE, from platform scope, for the same reason a theme is: a tenant-bound
    // request is isolated and sees only what is already its own, so if the operator could not put a
    // site on an appearance from its record, nothing could ever put it on a new one.
    const siteAppearance = !current.isWorkspace && row.appearance !== undefined
      ? CoercionUtils.toKey(row.appearance)
      : undefined;
    if (siteAppearance !== undefined) {
      this.assertAppearanceInstalled(siteAppearance);
      delete row.appearance;
    }
    if (theme !== undefined) {
      const slug = CoercionUtils.toString(theme);
      if (current.isWorkspace && slug) throw new Error('A workspace has no storefront, so it takes no theme.');
    }
    if (plugins !== undefined) this.assertPluginsInstalled(TenantAdminService.slugs(plugins));

    // Checked against the tenant as this save leaves it, before anything is written: a site's sign-up
    // workspaces, and a workspace itself, must each still have somewhere to be opened. Only a change
    // of addresses, their roles or the sign-up setting can take that away.
    if (signup || row.primaryHost !== undefined || row.hostAliases !== undefined || row.hostRoles !== undefined) {
      await this.assertStillOpenable(current, row, signup);
    }
    const tenant = await this.registry.update(id, row);
    if (plugins !== undefined) await this.applyPlugins(tenant.id, TenantAdminService.slugs(plugins));
    if (theme !== undefined) await this.applyTheme(tenant.id, CoercionUtils.toString(theme));
    if (siteAppearance !== undefined) await this.applySiteAppearance(tenant.id, siteAppearance);
    if (signup) await signup.write(this.db, tenant.id);

    await this.record('tenant.update', tenant.slug, actor, { id: tenant.id, patch });
    await this.gateway.notify();
    return this.summarize(tenant);
  }

  /** Brings the site's enabled plugins to exactly `wanted` — enabling what is new, disabling what left. */
  private async applyPlugins(tenantId: string, wanted: string[]): Promise<void> {
    const state = new PluginTenantStateService(this.db);
    const current = await state.listEnabled(tenantId);
    for (const slug of wanted.filter((entry) => !current.includes(entry))) await state.enable(tenantId, slug);
    for (const slug of current.filter((entry) => !wanted.includes(entry))) await state.disable(tenantId, slug);
    PluginTenantAccess.invalidate(tenantId);
  }

  /**
   * Writes the site's `admin_appearance` setting — the one an operator assigns from the site record.
   *
   * Inside `withTenant` on the owner connection: the owner is a superuser and bypasses row-level
   * security, so without this scope the write would land on whichever `_system_meta` row the
   * unbound connection sees — the PLATFORM's — and restyle the operator's own console instead of
   * the site's. The empty slug means the built-in default, and is stored as `''` rather than
   * deleted, so the setting keeps saying what was chosen.
   */
  private async applySiteAppearance(tenantId: string, slug: string): Promise<void> {
    await this.writeSetting(tenantId, SystemConstants.META_KEY.ADMIN_APPEARANCE, slug === 'default' ? '' : slug);
  }

  /** Copies the seller's country and languages that are set; the new site's owner changes them in Localization. */
  private async inheritLocale(tenantId: string, sellerId: string): Promise<void> {
    const keys = [PlatformCountryUtils.SETTING_KEY, ...PlatformCountryUtils.LANGUAGE_KEYS];
    const values = await this.db.withTenant(sellerId, async () => {
      const found: Array<[string, string]> = [];
      for (const key of keys) {
        const value = CoercionUtils.toString((await this.db.findOne(SystemConstants.TABLE.META, { key }))?.value);
        if (value) found.push([key, value]);
      }
      return found;
    });
    for (const [key, value] of values) await this.writeSetting(tenantId, key, value);
  }

  private async writeSetting(tenantId: string, key: string, value: string): Promise<void> {
    await this.db.withTenant(tenantId, async () => {
      const existing = await this.db.findOne(SystemConstants.TABLE.META, { key });
      if (existing) await this.db.update(SystemConstants.TABLE.META, { key }, { value, updated_at: new Date() });
      else await this.db.insert(SystemConstants.TABLE.META, { key, value, updated_at: new Date() });
    });
  }

  /** Activates the chosen theme, or clears the current one when the choice is empty. */
  private async applyTheme(tenantId: string, slug: string): Promise<void> {
    const state = new TenantThemeStateService(this.db);
    const active = (await TenantThemeAccess.choiceForAsync(tenantId)).activeSlug;
    if (slug) await state.activate(tenantId, slug);
    else if (active) await state.disable(tenantId, active);
    TenantThemeAccess.invalidate(tenantId);
  }

  /** Writes `backups/tenants/tenant-<slug>-<ts>.tar.gz` and returns the catalog entry the Backups page shows. */

  private async assertStillOpenable(current: TenantRecord, row: Record<string, unknown>, signup: TenantSignupWorkspace | null | undefined): Promise<void> {
    const after = TenantRegistryService.identityAfter(current, row);
    if (!current.isWorkspace) (signup ?? await TenantSignupWorkspace.read(this.db, current.id)).assertOpenableOn(after);
    if (current.isWorkspace && !after.hosts.length && !(await TenantSummary.sellerConsoleOf(this.db, this.registry, current.id))) {
      throw new Error('This workspace would have no address and no console to be opened in: only one sold by a site with a console for its customers may go without one.');
    }
  }
}