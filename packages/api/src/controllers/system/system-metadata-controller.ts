import { PluginOwners, PluginTenantAccess, RequestContextUtils, RequestServerTiming, SiteContentRevision, StandaloneSitePolicy, TenantMode, TenantResolverService, AdminScope, CircleSignInDirectory, TenantRegistryService } from '@fromcode119/core';
import { Request, Response } from 'express';
import { ApplicationUrlUtils, Logger, PluginState, SiteIconResolver, StorefrontContentSecurityPolicy, SystemConstants, SystemSettingsExposureUtils, ThemeState } from '@fromcode119/core';
import path from 'path';
import { SystemControllerRuntime } from '@api/controllers/system/system-controller-runtime';
import { AdminNavigationScopeFilter } from '@api/services/system/admin-navigation-scope-filter';
import { SiteHoldingPage } from '@api/services/tenants/site-holding-page';
import { SiteVisibilityGate } from '@api/server/site-visibility-gate';
import { FrontendMetadataCachePolicy } from '@api/services/system/frontend-metadata-cache-policy';
import { FrontendMetadataMenuPolicy } from '@api/services/system/frontend-metadata-menu-policy';
import { AdminSchemaLocalization } from '@api/services/system/admin-schema-localization';
import { StepTimer } from '@api/services/system/step-timer';
import { FrontendMetadataCache } from '@api/services/system/frontend-metadata-cache';
import { IFrontendMetadataParts } from '@api/services/system/interfaces/frontend-metadata-parts.interface';

/**
 * The metadata documents the admin and the storefront boot from — navigation, enabled plugins,
 * theme and exposed settings, assembled per request and per tenant.
 *
 * Split out of SystemAdminController (531 lines) 2026-09-09 — one concern per controller, matching the
 * other system controllers. Composed by SystemController with the same runtime.
 */
export class SystemMetadataController {
  /** A `/system/frontend` answer slower than this logs where its time went (StepTimer). */
  static readonly SLOW_FRONTEND_METADATA_MS = 2_000;
  private static readonly logger = new Logger({ namespace: 'system-frontend' });

  /** The site's parts of `/system/frontend`, computed once per site and content revision. */
  private readonly frontendParts = new FrontendMetadataCache();

  constructor(private readonly runtime: SystemControllerRuntime) {}

  async getAdminMetadata(req: Request, res: Response) {
    try {
      const metadata = await this.runtime.manager.getAdminMetadata() as any;
      const runtimeModules = this.runtime.manager.getRuntimeModules();
      const frontendMeta = await this.runtime.themeManager.getFrontendMetadata(runtimeModules);

      if (frontendMeta?.activeTheme) {
        metadata.activeTheme = {
          ...frontendMeta.activeTheme,
          ui: { ...(frontendMeta.activeTheme.ui || {}), css: [], entry: undefined },
        };
      }
      // The console's import map gets the PLATFORM's modules only. A theme's own `runtimeModules` are
      // storefront business: merged in here, a site's theme could map a name the console imports to its
      // own URL and run code on the console's origin, in whoever opened that site — a platform admin
      // included. The console takes the theme's entry and CSS out above for the same reason.
      metadata.runtimeModules = runtimeModules;

      const settings = await this.runtime.db.find(SystemConstants.TABLE.META);
      // This route is `auth.guard()` — ANY authenticated user, including a storefront customer.
      // Only declared, operator-visible settings may leave here; the raw table also holds every
      // user's TOTP secret/recovery codes and the SCIM + API machine tokens. And of the declared ones,
      // a member who may not manage settings gets only what the console reads to display itself — the
      // firewall, rate limits and deployment settings stay with the settings screen's `system:manage`.
      metadata.settings = await this.runtime.auth.holdsPermission(req, ['system:manage'])
        ? SystemSettingsExposureUtils.toExposableSettingsMap(settings)
        : SystemSettingsExposureUtils.toMemberSettingsMap(settings);
      // Plugin collection names, field labels and menu entries in the console's language, from each
      // plugin's own dictionary; whatever a plugin has not translated goes out as declared.
      // The person's own console language, else the site's default (AdminConsoleLocale). This payload
      // is per caller and never cached, so a personal choice is safe here.
      const localizer = await AdminSchemaLocalization.forRequest(this.runtime.manager, req);
      metadata.plugins = (metadata.plugins || []).map((plugin: any) => ({
        ...plugin,
        admin: {
          ...plugin.admin,
          collections: (plugin.admin?.collections || []).map((collection: any) => localizer.collection(plugin.slug, collection)),
          widgets: localizer.widgets(plugin.slug, plugin.admin?.widgets),
        },
      }));
      const adminLabels = new Map<string, string>((metadata.plugins || []).map((plugin: any) => [plugin.slug, String(plugin.admin?.label || '')]));
      metadata.menu = localizer.menu(metadata.menu || [], (slug) => adminLabels.get(slug) || '');
      metadata.secondaryPanel = localizer.panel(metadata.secondaryPanel || this.runtime.buildDefaultSecondaryPanel(), 'system');
      // Two filters, one place. Platform-only entries (Sites, Sources) never reach a tenant admin's
      // payload; site-only entries never reach an operator standing on no site, because with no
      // tenant bound their screens would answer zero rows and say nothing about why. Both are applied
      // HERE, server side: hiding in the client would still hand the payload out.
      const isPlatformAdmin = await this.runtime.isPlatformAdmin(req);
      const menu = AdminNavigationScopeFilter.apply(metadata.menu, isPlatformAdmin);
      const panel = AdminNavigationScopeFilter.applyToPanel(metadata.secondaryPanel, isPlatformAdmin);
      metadata.menu = menu.menu;
      metadata.secondaryPanel = panel.panel;
      // What scope this payload describes, and which paths it withheld — so the console can say
      // "this page belongs to a site" for a bookmarked link instead of rendering an empty screen.
      metadata.scope = AdminNavigationScopeFilter.hasSite() ? AdminScope.SITE : AdminScope.PLATFORM;
      metadata.siteScopedPaths = [...new Set([...menu.removedPaths, ...panel.removedPaths])];
      // The mirror: withheld because a site IS selected and these belong to the platform. Reported
      // separately because the two need opposite advice — one says "choose a site", the other says
      // "switch to Platform".
      metadata.platformScopedPaths = [...new Set([...menu.platformPaths, ...panel.platformPaths])];
      res.json(metadata);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }


  async getFrontendMetadata(req: Request, res: Response) {
    // Every storefront page waits on this answer; when it is slow, the log says which step was.
    RequestServerTiming.handlerReached();
    const steps = new StepTimer(undefined, (name, ms) => RequestServerTiming.record(`fm-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, ms));
    const metadata = await this.runtime.themeManager.getFrontendMetadata(this.runtime.manager.getRuntimeModules());
    steps.mark('theme');
    // Both axes (T2): a tenant's storefront lists — and server-renders with — only the plugins its site
    // runs. The frontend derives its render signature from this list, so two sites with different plugin
    // sets get different SSR worlds, and a plugin a site does not run never contributes a slot to its pages.
    const plugins = this.runtime.manager.getSortedPlugins(
      this.runtime.manager.getPlugins().filter((plugin: any) =>
        plugin.state === PluginState.ACTIVE && PluginTenantAccess.isEnabledForCurrentTenant(plugin.manifest.slug))
    ).map((plugin: any) => ({
      namespace: plugin.manifest.namespace,
      slug: plugin.manifest.slug,
      version: plugin.manifest.version,
      name: plugin.manifest.name,
      capabilities: plugin.manifest.capabilities,
      // A plugin a SITE uploaded reaches the storefront only as sandboxed widgets: nothing else of its
      // `ui` is handed to the page, whatever its manifest says (TenantPluginPackagePolicy refuses the
      // rest on upload and at every boot; this holds even for one that slipped past).
      ui: PluginOwners.ownerOf(plugin.manifest.slug)
        ? { widgets: plugin.manifest.ui?.widgets ?? [] }
        : {
          ...(plugin.manifest.ui || {}),
          headInjections: this.runtime.manager.getHeadInjections(plugin.manifest.slug),
        },
    }));

    steps.mark('plugins');
    // The site's parts — the same for every visitor of this site at this revision, with this plugin set
    // and theme — kept per site (FrontendMetadataCache). Nothing in them depends on who is asking.
    const signature = JSON.stringify([
      (metadata as any)?.activeTheme ? [(metadata as any).activeTheme.slug, (metadata as any).activeTheme.version, (metadata as any).activeTheme.assetVersion] : null,
      plugins.map((plugin: any) => `${plugin.slug}@${plugin.version}`),
    ]);
    const parts = await this.frontendParts.get(signature, () => this.computeFrontendParts(steps, (metadata as any)?.menu));
    steps.mark('parts');
    const { publicSettings, pluginPublicSettings, ssrGenerationCap, ssrRenderMemoryMb, ssrRenderTimeoutMs, siteIcon, menu } = parts;

    // WHICH SITE this is and whether it is open yet. The storefront cannot ask the tenant table — it
    // has no tenant knowledge, it forwards a host and the api resolves — so the one payload it
    // already fetches per render is where the answer belongs. It decides the robots directive and,
    // for a site that is not published, whether to render at all.
    const tenantId = RequestContextUtils.getTenantId();
    const site = tenantId
      ? await TenantResolverService.shared(this.runtime.db).resolveById(tenantId)
      : null;
    const circle = site ? await new CircleSignInDirectory(this.runtime.db, new TenantRegistryService(this.runtime.db, TenantResolverService.shared(this.runtime.db))).forSite(site.id) : null;
    steps.mark('site');
    const preview = site && !site.isReadable ? await new SiteVisibilityGate(this.runtime.db).canPreview(site, req) : false;
    steps.mark('menu');

    // A private site's answer is not cacheable at the edge: it changes the moment somebody presses
    // Publish, and a cached "closed" would outlive the decision. A console request is never shared
    // either — see FrontendMetadataCachePolicy.
    res.set('Cache-Control', FrontendMetadataCachePolicy.resolve((req as any).tenantSurface, Boolean(site && !site.isIndexable)));
    // A single-site deployment has no site row, so the same two answers come from its platform
    // settings (Settings → General → Site). Null on a deployment with sites: a request with no tenant
    // there is the platform's own, and the storefront must keep treating it as it always has.
    const standalone = !site && !TenantMode.isEnabled()
      ? { isProduction: await StandaloneSitePolicy.isProduction(), isIndexable: await StandaloneSitePolicy.isIndexable() }
      : null;
    steps.mark('standalone');
    const contentSecurityPolicy = StorefrontContentSecurityPolicy.of(this.runtime.themeManager.getThemes().find((theme) => theme.state === ThemeState.ACTIVE) ?? null, plugins,
      await this.apiOrigins(site?.id ?? null), pluginPublicSettings);
    steps.mark('csp');
    const payload = {
      ...metadata,
      standalone,
      site: site
        ? {
          id: site.id,
          slug: site.slug,
          visibility: String(site.visibility.value),
          // Told to every visitor, not just preview holders: a non-production site is one whose
          // checkout will refuse, and somebody testing it deserves to know that before they try
          // rather than after.
          environment: String(site.environment.value),
          isProduction: site.environment.isProduction,
          isIndexable: site.isIndexable,
          isReadable: site.isReadable,
          // Only a closed site has something to say instead of its pages, and only its answer is never cached.
          holdingMessage: site.isReadable ? '' : String((await (this.runtime.db as any).findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.HOLDING_MESSAGE }))?.value ?? ''),
          // The page itself, as the site's theme draws it; a visitor who may read the site never needs it.
          holdingPage: site.isReadable || preview ? '' : await SiteHoldingPage.html(this.runtime.db as any, this.runtime.themeManager, site),
          // Whether THIS caller may read a site that is not published. The storefront cannot work
          // this out — it holds an opaque cookie and knows nothing about sites — so the payload it
          // already fetches per render is where the answer belongs. It decides whether to render the
          // site at all, and whether to say out loud that only this person can see it.
          //
          // ASKED ONLY OF A CLOSED SITE, and that is not an optimisation. A readable site's payload
          // is cached at the edge for everyone; a per-caller answer inside it would be served to the
          // next anonymous visitor, who would then be told a published site is private. A closed
          // site's payload is `no-store` (below), which is what makes a per-caller field safe there.
          preview,
          // Whether this site shares a sign-in with its circle, and when it asks who is visiting.
          circleSignIn: circle ? { recognition: circle.settings.recognition } : null,
        }
        : null,
      // The admin's navigation, in the console's language — the admin reads its menu from this payload
      // too, so leaving it as declared put the plugins' entries back into English. Never on a site's own
      // host: see FrontendMetadataMenuPolicy.
      menu: FrontendMetadataMenuPolicy.resolve((req as any).tenantSurface, menu),
      plugins,
      publicSettings,
      // The runtime `globalSettings`: each plugin's public settings, plus the site's own public ones.
      settings: { ...pluginPublicSettings, [SystemConstants.PUBLIC_SETTINGS_NAMESPACE]: publicSettings },
      ssrGenerationCap,
      ssrRenderMemoryMb,
      ssrRenderTimeoutMs,
      // Which file `/favicon.ico` and `/apple-touch-icon.png` serve, and where it comes from — the
      // storefront redirects to it, and the admin names it beside the empty Site icon setting.
      siteIcon,
      // What the storefront's rendered-page cache is keyed on: it changes on every write that can
      // reach this site's pages (see SiteContentRevision).
      contentRevision: SiteContentRevision.current(tenantId),
      // Where a site's OWN theme may load from and send to; null for a platform theme. The storefront
      // sends it as the Content-Security-Policy of every page.
      contentSecurityPolicy,
    };
    // What is left of `api-total` once `api-pre` and these steps are taken off is this answer's serialising and sending.
    const slow = steps.slowReport(SystemMetadataController.SLOW_FRONTEND_METADATA_MS);
    if (slow) SystemMetadataController.logger.warn(`Slow /system/frontend for ${String(req.headers['x-forwarded-host'] || req.headers.host || '')}: ${slow}`);
    res.json(payload);
  }
  /** The site's parts of `/system/frontend`; `steps` records where a fresh computation spends its time. */
  private async computeFrontendParts(steps: StepTimer, declaredMenu: unknown): Promise<IFrontendMetadataParts> {
    const adminMetadata = await this.runtime.manager.getAdminMetadata() as any;
    steps.mark('adminMetadata');
    const publicSettings = await this.runtime.publicFrontendSettings.getSettings(this.runtime.db);
    steps.mark('publicSettings');
    // Per-plugin, security-filtered settings (only fields flagged `public: true`) keyed by
    // namespace/slug — consumed by the storefront via `runtime.globalSettings`.
    const pluginPublicSettings = await this.runtime.manager.getPublicFrontendPluginSettings();
    steps.mark('pluginSettings');

    // How many server-render worlds the storefront keeps resident (Settings → Infrastructure). The
    // frontend reads it off this payload rather than owning a constant, so the operator's number is the
    // one in force; the default here mirrors the declared setting's own default and nothing else.
    const capRow = await this.runtime.db.findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.SSR_GENERATION_CAP }).catch(() => null);
    const declaredCap = Number(capRow?.value);
    const ssrGenerationCap = Number.isFinite(declaredCap) && declaredCap >= 1 ? Math.floor(declaredCap) : SystemConstants.SSR_GENERATION_CAP_DEFAULT;
    // T5b: each resident world is a process; its heap ceiling and per-render deadline are declared here too.
    const declaredNumber = async (key: string, fallback: number) => {
      const row = await this.runtime.db.findOne(SystemConstants.TABLE.META, { key }).catch(() => null);
      const value = Number(row?.value);
      return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
    };
    const ssrRenderMemoryMb = await declaredNumber(SystemConstants.META_KEY.SSR_RENDER_MEMORY_MB, SystemConstants.SSR_RENDER_MEMORY_MB_DEFAULT);
    const ssrRenderTimeoutMs = await declaredNumber(SystemConstants.META_KEY.SSR_RENDER_TIMEOUT_MS, SystemConstants.SSR_RENDER_TIMEOUT_MS_DEFAULT);
    steps.mark('renderLimits');
    const themeSlug = String(this.runtime.themeManager.getActiveThemeManifest()?.slug || '').trim();
    const siteIcon = await SiteIconResolver.resolve(this.runtime.db, themeSlug
      ? { slug: themeSlug, uiDirectory: path.resolve(this.runtime.themeManager.getThemeDirectory(themeSlug), 'ui') }
      : null);
    steps.mark('siteIcon');
    // The admin's navigation in the console's language: derived from the admin metadata, the plugins' own
    // dictionaries and the site's "Admin default locale", so it is the site's, and kept with its other parts
    // rather than rebuilt (and its locale setting re-read) for every storefront page.
    const menu = (await AdminSchemaLocalization.forSite(this.runtime.manager)).menu(
      Array.isArray(adminMetadata?.menu) ? adminMetadata.menu : (Array.isArray(declaredMenu) ? declaredMenu : []),
      (slug) => String((adminMetadata?.plugins || []).find((plugin: any) => plugin?.slug === slug)?.admin?.label || ''),
    );
    steps.mark('menu');
    return { publicSettings, pluginPublicSettings, ssrGenerationCap, ssrRenderMemoryMb, ssrRenderTimeoutMs, siteIcon, menu };
  }

  /**
   * The platform's api address as an origin a site's own theme may load from — unless that address is
   * ANOTHER site's domain, as on a deployment whose first site took the platform's host. A page calls the
   * api on its own origin, so nothing needs it there, and the header would tie two separate sites together.
   */
  private async apiOrigins(siteId: string | null): Promise<string[]> {
    const origin = ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.API_APP);
    if (!origin || !siteId) return [origin];
    const url = new URL(origin);
    const tenants = TenantResolverService.shared(this.runtime.db);
    const owner = await tenants.resolveByHost(url.host) ?? await tenants.resolveByHost(url.hostname);
    return owner && owner.id !== siteId ? [] : [origin];
  }
}
