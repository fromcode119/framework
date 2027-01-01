import { IOwnCopyAnswer } from '@core/tenant/own-copy/interfaces/own-copy-answer.interface';
import { IOwnCopyExtension } from '@core/tenant/own-copy/interfaces/own-copy-extension.interface';
import { IOwnCopyOrder } from '@core/tenant/own-copy/interfaces/own-copy-order.interface';
import { ISharedAddress } from '@core/tenant/shown-site/interfaces/shared-address.interface';
import { ISiteOpening } from '@core/tenant/interfaces/site-opening.interface';
import { IWorkspacePlanGrant } from '@core/tenant/interfaces/workspace-plan-grant.interface';

/**
 * The `context.tenants` surface of {@link PluginContext}.
 *
 * A deployment may serve one site or many. A plugin never scopes its own queries — the framework does
 * that, whether or not the plugin asks — but work that runs OUTSIDE a request (a boot-time backfill,
 * a default row, a one-off normalisation) has no site to belong to, and there was previously no way
 * to say "do this for each of them". Such work was skipped or refused, silently, for every site.
 */
export interface IPluginContextTenants {
  /**
   * Runs `work` once per site, each inside that site's own scope.
   *
   * Inside a request it runs once, for the current site — the only site the request is about. A site
   * whose run throws is logged against its own id and does not stop the others. Returns how many
   * sites it ran for.
   */
  forEach(work: () => Promise<void>): Promise<number>;

  /**
   * The site this code is running for, or null outside a request (boot, a timer, a job).
   *
   * Async in both worlds: an isolated plugin runs in its own process and must ask the host. A
   * signature that differed between them is the shape of bug this whole surface exists to prevent.
   *
   * For a cache key or a log line, never for a value you STORE: it is null while the deployment has one
   * site and that site's id from the day a second is added, so records filed under it stop being found.
   * A plugin's rows need no site of their own (the framework keeps them apart); where a stored name is
   * unavoidable, use {@link siteKey}.
   */
  current(): Promise<string | null>;

  /**
   * The site's permanent key, safe to store: the same with one site, after a second is added, and after
   * the site's id changes. Null only where sites are on and no site is bound (boot, a platform task).
   */
  siteKey(): Promise<string | null>;

  /** Whether this deployment serves more than one site. For deciding whether to fan work out. */
  isMultiSite(): Promise<boolean>;

  /**
   * The absolute base URLs of the site this code is running for — use them for any link that leaves
   * the platform. Outside a request, or on a single-site deployment, the platform's configured URLs.
   * `admin` is the console's: where no site is bound it is the platform console, the one address a
   * platform-wide integration (an OAuth redirect, a webhook) can be registered at.
   */
  baseUrls(): Promise<{ frontend: string; api: string; admin: string }>;

  /**
   * The absolute address of an api endpoint (`ApiPathUtils.pluginPath(slug, path)`) for the site this
   * code runs for — or, with no site bound, the platform's. On a host that is the api the base path is
   * left out (`https://api.example.com/plugins/<slug>/...`); elsewhere it is kept. '' when no api
   * address is declared.
   */
  apiUrl(apiPath: string): Promise<string>;

  /**
   * The absolute address of a short root path the plugin claims in its manifest's `shortPaths`
   * (`shortUrl('/r/abc')` → `https://shop.com/r/abc`), on the site's own domain and not its api
   * host, because people read it in messages. '' when no address is declared. A workspace sold through its seller's customers' console has no address of its
   * own: its short addresses are on the seller's domain, with a key naming the workspace in front of
   * the rest (`https://seller.com/r/<key>/abc`); the plugin still receives `/r/abc`.
   */
  shortUrl(path: string): Promise<string>;

  /**
   * Whether visitors can open the site this code is running for, and, while it is being built or kept private,
   * the operator's line, the promised day and the steps its theme names. Open where no site is bound. A page
   * that is not up yet is not "live": say what is so.
   */
  opening(): Promise<ISiteOpening>;

  /** The plan the site that sold this workspace grants it, or null. */
  workspacePlan(): Promise<IWorkspacePlanGrant | null>;

  /** On a selling site: sets the plan on the workspaces it sold `userId`; null takes it back. */
  grantWorkspacePlan(userId: string, grant: IWorkspacePlanGrant | null): Promise<number>;

  /** On a selling site: the accounts it sold a workspace to, so a plan change can reach all of them. */
  soldWorkspaceOwners(): Promise<string[]>;

  /** On a selling site: whether `userId` bought a workspace here and none of theirs has been handed over yet. */
  isStillBuilding(userId: string): Promise<boolean>;

  /** Whether another site sold this workspace. False on its owner's own server, where `askSeller` reaches nobody. */
  isSold(): Promise<boolean>;

  /**
   * In a workspace somebody sold: puts a request to the site that sold it and returns that site's answer. The
   * selling site's plugins answer it on the hook `tenants:sold-workspace:<topic>`, run in that site's own scope
   * with `{ workspaceId, buyerUserId, payload, answer }`: a handler returns the same object with `answer` set.
   * Null when nobody sold this workspace or nothing on the selling site answered. The caller decides who in the
   * workspace may ask; the workspace and its buyer are read from the sale, never taken from the caller.
   */
  askSeller(topic: string, payload?: Record<string, unknown>): Promise<unknown>;

  /**
   * This site's part of an address it shares: `path` is `/de` for a site shown at `example.com/de` and '' for a
   * site on its own, `shows` the paths of the sites shown under THIS site's address. An outside service that
   * holds one entry per address answers the site that owns it: mark what you send with `path`, and there hand
   * an answer that is another path's on with {@link askShownSite}.
   */
  sharedAddress(): Promise<ISharedAddress>;

  /**
   * On the site that owns an address: hands something that arrived there to the site shown at `path` of it and
   * returns that site's answer. Its plugins answer on the hook `tenants:shown-site:<topic>`, run in that site's own
   * scope with `{ fromSiteId, payload, answer }`: a handler returns the same object with `answer` set. Null when
   * no site is shown there or nothing on it answered.
   */
  askShownSite(path: string, topic: string, payload?: Record<string, unknown>): Promise<unknown>;

  /** On a selling site: what a workspace it sold runs, to issue a key for. Refused for any other workspace. */
  ownCopyExtensions(workspaceId: string): Promise<IOwnCopyExtension[]>;

  /**
   * On a selling site: starts building the package a workspace it sold is taken away with, to run on its
   * buyer's own server. Returns at once; the workspace's `ownCopy()` says when it is ready.
   */
  handOverCopy(workspaceId: string, order: IOwnCopyOrder): Promise<IOwnCopyAnswer>;

  /** In a workspace: how far its own copy is. */
  ownCopy(): Promise<IOwnCopyAnswer>;

  /**
   * In a workspace: the api path its finished package is downloaded from, for an hour; null while there is
   * none. The path is the whole credential, so the caller decides who in the workspace may have it.
   */
  ownCopyLink(): Promise<string | null>;
}
