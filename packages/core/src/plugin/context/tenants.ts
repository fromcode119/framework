import { ApplicationUrlUtils } from '@core/utils/application-url-utils';
import { PluginSitesForEach } from '@core/plugin/tenant/plugin-sites-for-each';
import { SiteBaseUrl } from '@core/tenant/site-base-url';
import { RequestContextUtils } from '@core/context/request-context';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { SiteOpening } from '@core/tenant/site-opening';
import { ISiteOpening } from '@core/tenant/interfaces/site-opening.interface';
import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { TenantMode } from '@core/tenant/tenant-mode';
import { SiteKey } from '@core/tenant/site-key';
import { OwnCopyContextProxy } from '@core/plugin/context/own-copy';
import { WorkspaceSale } from '@core/tenant/workspace-sale';
import { SoldWorkspaceRequest } from '@core/tenant/sold-workspace-request';
import { ShownSiteRequest } from '@core/tenant/shown-site/shown-site-request';
import { ShownSites } from '@core/tenant/shown-site/shown-sites';
import { ISharedAddress } from '@core/tenant/shown-site/interfaces/shared-address.interface';
import { WorkspacePlanGrants } from '@core/tenant/workspace-plan-grants';
import { IWorkspacePlanGrant } from '@core/tenant/interfaces/workspace-plan-grant.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';

/**
 * `context.tenants` — how a plugin does work that belongs to every site.
 *
 * It exists because there was no way to do it. A plugin's `onInit` runs at BOOT, where there is no
 * request and therefore no tenant, and every tenant-scoped query made there is skipped by the
 * tenancy guard (a read) or refused by row-level security (a write). The plugin sees a warning in a
 * log it does not read and its one-off normalisation, backfill or default silently never happens —
 * for any site. That was the only outcome available: the framework had no tenancy surface at all,
 * so "do this for each site" could not be expressed, only got wrong.
 *
 * Inside a REQUEST none of this applies: there is exactly one tenant, `current()` names it, and a
 * plugin should just do the work.
 */
export class TenantsContextProxy {
  static createTenantsProxy(manager: IPluginManagerInterface, pluginSlug: string, security?: Parameters<typeof OwnCopyContextProxy.create>[1]) {
    return {
      /**
       * Runs `work` once for every site that has this plugin, each inside that site's own scope.
       *
       * Use it for boot-time work that touches this plugin's tables: a backfill, a default row, a
       * one-off normalisation. Inside a request it runs once, for the current site, because that is
       * the only site the request is about.
       *
       * A site whose run throws is logged against its own id and does not stop the others: one
       * customer's bad data must not halt every other customer's boot.
       *
       * Returns how many sites it ran for, so a caller can say so rather than assume.
       */
      forEach: async (work: () => Promise<void>): Promise<number> =>
        PluginSitesForEach.run(pluginSlug, manager.db, `${pluginSlug}:tenants.forEach`, work),

      /**
       * The site this code is running for, or null outside a request (boot, a timer, a job).
       *
       * ASYNC even though the answer is known synchronously here. An isolated plugin runs in its own
       * process and has to ask the host, so a synchronous version would be a string in one world and
       * a Promise in the other — the shape of bug that had a plugin log success for a call that had
       * failed. One signature, both worlds.
       */
      current: async (): Promise<string | null> => RequestContextUtils.getTenantId() ?? null,

      /** The site's permanent key, the one to STORE: the same before and after a second site is added. */
      siteKey: async (): Promise<string | null> => SiteKey.current(manager.db),

      /**
       * The absolute base URLs of the SITE this code is running for.
       *
       * Use these for any link that LEAVES the platform — an email, a webhook payload, a PDF. Every
       * one of them used to be built from the deployment's configured URL, which is the PLATFORM's
       * host and carries no tenant: the recipient clicked, landed where tenancy could not resolve
       * them, and got a 404. A legally required unsubscribe link was one of them.
       *
       * `frontend` is where a person goes; `api` is where a link that hits an endpoint goes, which
       * on a site with an `api.` alias is a different host. `admin` is the console's — the platform
       * console where no site is bound, which on a multi-site deployment has no frontend of its own.
       * Outside a request, on a single-site deployment, or when the site cannot be resolved, all three
       * are the platform's configured URLs — exactly what every caller got before.
       */
      baseUrls: async (): Promise<{ frontend: string; api: string; admin: string }> => ({
        frontend: await SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP),
        api: await SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.API_APP),
        admin: await SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.ADMIN_APP),
      }),

      /**
       * The absolute address of one of this plugin's api endpoints (`ApiPathUtils.pluginPath(...)`)
       * for an address that LEAVES the platform — an OAuth redirect, a webhook. On a host that is the
       * api it carries no api base path (`https://api.example.com/plugins/<slug>/...`).
       */
      apiUrl: async (apiPath: string): Promise<string> => SiteBaseUrl.apiUrlForCurrentSite(apiPath),

      /** The absolute address of a short root path this plugin claims in `shortPaths` (`/r/<code>`). */
      shortUrl: async (path: string): Promise<string> => SiteBaseUrl.shortUrlForCurrentSite(path),

      /**
       * Whether this deployment serves more than one site.
       *
       * For a plugin deciding whether work is worth fanning out — NOT for deciding whether to scope
       * a query. Scoping is the framework's job and happens whether or not a plugin asks.
       */
      isMultiSite: async (): Promise<boolean> => TenantMode.isEnabled(),
      /** Whether visitors can open this site, and while they cannot, how far the work on it is. */
      opening: async (): Promise<ISiteOpening> => {
        const tenantId = RequestContextUtils.getTenantId();
        const site = tenantId ? await TenantResolverService.shared(manager.db).resolveById(tenantId) : null;
        if (!site || site.visibility.isReadable) return SiteOpening.OPEN;
        const themes = manager.themeManager;
        return SiteOpening.read(
          async (key) => (await manager.db.findOne(SystemConstants.TABLE.META, { key }))?.value,
          themes?.getActiveThemeManifest() ?? null, themes ? CoercionUtils.toObject(await themes.getActiveThemeVariables()) : {},
        );
      },
      /**
       * The plan the site that sold THIS workspace grants it — its limits and where to upgrade — or null
       * when nobody sold it (a site, or a workspace made by hand) or its seller has granted no plan.
       * Null means no plan applies: a plugin enforces only the limits a plan actually sets.
       */
      workspacePlan: async (): Promise<IWorkspacePlanGrant | null> => {
        const tenantId = RequestContextUtils.getTenantId();
        return tenantId ? WorkspaceSale.readPlan(manager.db, tenantId) : null;
      },
      /**
       * Called on the SELLING site: sets the plan on every workspace this site sold the account `userId`
       * (null takes it back). Reaches no workspace another site sold. Returns how many it set.
       */
      grantWorkspacePlan: async (userId: string, grant: IWorkspacePlanGrant | null): Promise<number> => {
        const tenantId = RequestContextUtils.getTenantId();
        return tenantId ? new WorkspacePlanGrants(manager.db).grant(tenantId, userId, grant) : 0;
      },
      /** Called on the SELLING site: the accounts it sold a workspace to, each once. */
      soldWorkspaceOwners: async (): Promise<string[]> => {
        const tenantId = RequestContextUtils.getTenantId();
        return tenantId ? new WorkspacePlanGrants(manager.db).owners(tenantId) : [];
      },
      /** Called on the SELLING site: whether everything it sold this account is still being built. */
      isStillBuilding: async (userId: string): Promise<boolean> => {
        const tenantId = RequestContextUtils.getTenantId();
        return tenantId ? new WorkspacePlanGrants(manager.db).building(tenantId, userId) : false;
      },
      /** Whether another site sold this workspace, so there is somebody `askSeller` reaches. */
      isSold: async (): Promise<boolean> => {
        const tenantId = RequestContextUtils.getTenantId();
        return tenantId ? Boolean(await WorkspaceSale.read(manager.db, tenantId)) : false;
      },
      /** Called in a SOLD workspace: a request to the site that sold it, answered by that site's plugins. */
      askSeller: async (topic: string, payload: Record<string, unknown> = {}): Promise<unknown> =>
        new SoldWorkspaceRequest(manager.db, manager.hooks).ask(topic, payload),
      /** This site's path on an address it shares, and the paths of the sites shown under its own. */
      sharedAddress: async (): Promise<ISharedAddress> => {
        const tenantId = RequestContextUtils.getTenantId();
        return tenantId ? new ShownSites(manager.db).addressOf(tenantId) : { path: '', shows: [] };
      },
      /** Called on the site that OWNS an address: hands something to the site shown at one of its paths. */
      askShownSite: async (path: string, topic: string, payload: Record<string, unknown> = {}): Promise<unknown> =>
        new ShownSiteRequest(manager.db, manager.hooks).ask(path, topic, payload),
      ...OwnCopyContextProxy.create(manager, security),
    };
  }
}
