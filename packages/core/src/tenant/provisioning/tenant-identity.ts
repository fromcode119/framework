import { AdminScopeHeaderConstants } from '@core/constants/admin-scope-header.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { TenantKind } from '@core/tenant/tenant-kind';
import { TenantHostRole } from '@core/tenant/tenant-host-role';
import { TenantHostPlugins } from '@core/tenant/tenant-host-plugins';
import { SitePublicAddress } from '@core/tenant/site-public-address';
import { TenantVisibility } from '@core/enums/tenant-visibility.enum';
import { TenantEnvironment } from '@core/enums/tenant-environment.enum';
import { ApiVersionUtils } from '@core/api-version';
import { StorageConstants } from '@core/constants/storage.constants';
import { RequestSurfaceUtils } from '@core/utils/request-surface-utils';

/**
 * The operator-chosen identity of a tenant: id, slug, hosts, state — validated ONCE, here, before it
 * reaches a table or a filesystem path.
 *
 * Hosts are lowercased bare hostnames: no scheme, no path, no port. A host is a routing key; two
 * spellings of one host would be two keys, and `acme.com/` matching nothing is a support call.
 * The id is a path segment (uploads, backups), so it is confined to `[A-Za-z0-9_-]`.
 */
export class TenantIdentity {
  static readonly STATES = ['active', 'suspended', 'archived'] as const;
  private static readonly ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/;
  private static readonly SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
  private static readonly HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;
  private static readonly APPEARANCE = /^[a-z0-9][a-z0-9-]{0,62}$/;
  private static readonly CONSOLE_PATH = /^(\/[a-z0-9][a-z0-9-]{0,62}){1,4}$/;

  private constructor(
    readonly id: string,
    readonly slug: string,
    readonly primaryHost: string,
    readonly hostAliases: string[],
    readonly state: string,
    readonly kind: TenantKind,
    readonly visibility: TenantVisibility,
    readonly environment: TenantEnvironment,
    readonly appearance: string,
    /**
     * What each host answers with, where the operator chose. Host -> role.
     *
     * Only hosts this tenant actually has, and only roles that name something. A role for a host
     * that was just removed would sit in the row for ever, describing nothing.
     */
    readonly hostRoles: Record<string, string>,
    /**
     * The extension an api host answers at its root. Host -> plugin slug.
     *
     * Only hosts this tenant has whose DECLARED role is the api: a binding on any other host would
     * read as a choice and do nothing.
     */
    readonly hostPlugins: Record<string, string>,
    /**
     * Where this tenant's console answers on its own storefront hosts (`/admin`, `/team/console`), or
     * `''` for nowhere: the console is then reached only on the hosts whose role says so.
     */
    readonly consolePath: string,
    /** Where the site is shown under a path of another site (`example.com/de`), or `''`: on its own hosts. */
    readonly publicAddress: string,
  ) {}

  /** Every host this tenant answers on, primary first, deduped. A workspace with no address of its own has none. */
  get hosts(): string[] {
    return [...new Set([this.primaryHost, ...this.hostAliases].filter(Boolean))];
  }

  /**
   * A site is reached at its hosts, so it must have one, unless it is shown under a path of another site:
   * that is its address, and a host of its own would only lead there. A workspace need not either: one sold
   * by a site that has a console for all its customers is opened there, through the person's session. '' is
   * no host at all.
   */
  static primaryHostFor(kind: TenantKind, value: unknown, publicAddress = ''): string {
    if ((kind.isWorkspace || publicAddress) && !CoercionUtils.toKey(value)) return '';
    return TenantIdentity.host(value, 'primary host');
  }

  /** A valid tenant id, or an error saying why not. The id is a path segment, so it is confined to `[A-Za-z0-9_-]`. */
  static id(value: unknown): string {
    const id = CoercionUtils.toString(value);
    if (!TenantIdentity.ID.test(id)) {
      throw new Error(`Tenant id "${id}" must be letters, digits, dashes or underscores (it becomes a path segment).`);
    }
    return id;
  }

  static from(input: { id?: unknown; slug?: unknown; primaryHost?: unknown; hostAliases?: unknown; state?: unknown; kind?: unknown; visibility?: unknown; environment?: unknown; appearance?: unknown; hostRoles?: unknown; hostPlugins?: unknown; consolePath?: unknown; publicAddress?: unknown }): TenantIdentity {
    const slug = CoercionUtils.toKey(input.slug);
    if (!TenantIdentity.SLUG.test(slug)) {
      throw new Error(`Tenant slug "${slug}" must be lowercase letters, digits and dashes, starting with a letter or digit.`);
    }
    const id = TenantIdentity.id(CoercionUtils.toString(input.id) || slug);
    // The kind is REQUIRED: a site and a workspace route, log in and look different, so a tenant
    // without one is not a tenant the platform can serve. (The migration stamps existing rows.)
    const kind = TenantKind.parse(input.kind);
    if (!kind) throw new Error(`Tenant kind "${CoercionUtils.toString(input.kind)}" must be "site" or "workspace".`);
    const publicAddress = SitePublicAddress.validated(input.publicAddress);
    if (publicAddress && kind.isWorkspace) throw new Error('A workspace is a console on its own hosts, so it takes no public address.');
    const primaryHost = TenantIdentity.primaryHostFor(kind, input.primaryHost, publicAddress);
    const aliases = TenantIdentity.aliases(input.hostAliases).filter((alias) => alias !== primaryHost);
    if (!primaryHost && aliases.length && !kind.isWorkspace) throw new Error(`Name a primary host as well: "${aliases[0]}" is only another name for it.`);
    const state = CoercionUtils.toString(input.state) || 'active';
    if (!(TenantIdentity.STATES as readonly string[]).includes(state)) {
      throw new Error(`Tenant state "${state}" is not one of: ${TenantIdentity.STATES.join(', ')}.`);
    }
    // A site is PRIVATE unless it says otherwise. This is the one place the rule lives: a caller
    // that names no visibility gets the closed answer, so a site created by any path — the admin, an
    // import, a script — arrives shut and is opened deliberately. Unlike `kind` this is not required,
    // because "unstated" has a safe and obvious meaning here and refusing would break every existing
    // caller for no gain.
    const visibility = TenantVisibility.find(input.visibility) ?? TenantVisibility.PRIVATE;
    // A site is PRODUCTION unless it says otherwise — the OPPOSITE direction to visibility above, and
    // deliberately so. Closed-by-default is right for who may READ a site; it is wrong for whether a
    // site may SEND, because every caller that exists today creates a real site, and a new shop born
    // silently muted would not be discovered until a customer complained that no order confirmation
    // arrived. The one path that creates copies of live shops — the tenant import — passes
    // `non-production` explicitly rather than relying on a default.
    const environment = TenantEnvironment.find(input.environment) ?? TenantEnvironment.PRODUCTION;
    const appearance = TenantIdentity.appearanceFor(kind, input.appearance);
    const hostRoles = TenantIdentity.rolesFor([primaryHost, ...aliases].filter(Boolean), input.hostRoles);
    const hostPlugins = TenantIdentity.pluginsFor(hostRoles, input.hostPlugins);
    const consolePath = TenantIdentity.consolePathFor(input.consolePath);
    // A workspace's hosts already ARE its console; a path on them would name nothing.
    if (consolePath && kind.isWorkspace) throw new Error('A workspace is served as a console on its own hosts, so it takes no console path.');
    // The console finds its pages from the root of a host, and this site's pages are under a path of another's.
    if (consolePath && publicAddress) throw new Error(`A site shown at ${publicAddress} takes no console path: open its console from the platform's own.`);
    return new TenantIdentity(id, slug, primaryHost, aliases, state, kind, visibility, environment, appearance, hostRoles, hostPlugins, consolePath, publicAddress);
  }

  /**
   * The console path, normalised to `/segment[/segment…]`, lowercase, no trailing slash; `''` for none.
   *
   * A segment may not start with `_` (that space is the apps' own: `/_next`, `/_fc-console`), and the
   * path may not sit on a root the storefront host already hands to the api — a console mounted there
   * would answer in place of the uploads, the api or an extension's assets.
   */
  static consolePathFor(value: unknown): string {
    const raw = CoercionUtils.toKey(value).replace(/\/+$/, '');
    if (!raw) return '';
    const path = raw.startsWith('/') ? raw : `/${raw}`;
    if (!TenantIdentity.CONSOLE_PATH.test(path)) {
      throw new Error(`Console path "${path}" must be one or more segments of lowercase letters, digits and dashes, like /admin.`);
    }
    const root = `/${path.split('/')[1]}`;
    if (TenantIdentity.reservedConsoleRoots().includes(root)) {
      throw new Error(`Console path "${path}" starts with ${root}, which this host already serves; choose another path.`);
    }
    if (AdminScopeHeaderConstants.isPlatformMount(path)) {
      throw new Error(`Console path "${path}" ends with ${AdminScopeHeaderConstants.PATH}, where the console keeps the platform's own pages; choose another path.`);
    }
    return path;
  }

  /** The first segments a storefront host already sends somewhere else, from the constants that route them. */
  private static reservedConsoleRoots(): string[] {
    return [
      ApiVersionUtils.API_BASE_PATH,
      StorageConstants.ALL.DEFAULT_PUBLIC_URL,
      ...Object.keys(RequestSurfaceUtils.EXTENSION_ASSET_DIRS),
    ].map((prefix) => `/${String(prefix).split('/').filter(Boolean)[0] || ''}`);
  }

  /**
   * The declared roles, kept to hosts this tenant actually has.
   *
   * A role for a host that has just been removed would sit in the row for ever describing nothing,
   * and would come back to life the day somebody re-added that name — a setting nobody chose, which
   * is the whole class of problem this field exists to end. A role that names nothing is dropped for
   * the same reason: it would read as a choice and behave as the default.
   */
  private static rolesFor(hosts: string[], value: unknown): Record<string, string> {
    const known = new Set(hosts);
    const source = TenantIdentity.roleObject(value);
    const roles: Record<string, string> = {};

    for (const [rawHost, rawRole] of Object.entries(source)) {
      const host = CoercionUtils.toString(rawHost).trim().toLowerCase();
      const role = TenantHostRole.find(rawRole);
      if (known.has(host) && role) roles[host] = String(role.value);
    }

    return roles;
  }

  /**
   * The extension bound to each api host, kept to hosts that are still the tenant's AND still declared
   * as the api. Dropped otherwise, for the reason `rolesFor` drops a role: an entry for a removed host
   * would come back to life the day that name is re-added, and one on a non-api host would describe a
   * binding nothing honours.
   */
  private static pluginsFor(hostRoles: Record<string, string>, value: unknown): Record<string, string> {
    const bound = TenantHostPlugins.parse(value);
    const plugins: Record<string, string> = {};

    for (const [host, slug] of Object.entries(bound)) {
      if (hostRoles[host] === String(TenantHostRole.API.value)) plugins[host] = slug;
    }

    return plugins;
  }

  private static roleObject(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
    const raw = CoercionUtils.toString(value);
    if (!raw) return {};
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch {
      return {};
    }
  }

  /** A workspace names its appearance (`''` = the default console); a site has none and may not pass one. */
  private static appearanceFor(kind: TenantKind, value: unknown): string {
    const raw = CoercionUtils.toKey(value);
    if (!kind.isWorkspace) {
      if (raw) throw new Error('Only a workspace has an appearance; a site renders its theme and uses the shared admin.');
      return '';
    }
    if (!raw || raw === 'default') return '';
    if (!TenantIdentity.APPEARANCE.test(raw)) throw new Error(`Appearance "${raw}" must be lowercase letters, digits and dashes.`);
    return raw;
  }

  static host(value: unknown, label: string): string {
    const raw = CoercionUtils.toKey(value);
    if (!raw) throw new Error(`A tenant ${label} is required.`);
    if (/^[a-z]+:\/\//.test(raw) || raw.includes('/') || /:\d+$/.test(raw)) {
      throw new Error(`Tenant ${label} "${raw}" must be a bare hostname: no scheme, path or port.`);
    }
    if (!TenantIdentity.HOST.test(raw)) throw new Error(`Tenant ${label} "${raw}" is not a valid hostname.`);
    if (SitePublicAddress.isInnerHost(raw)) throw new Error(`Tenant ${label} "${raw}" is a name the platform uses inside; choose a real one.`);
    return raw;
  }

  static aliases(value: unknown): string[] {
    const list = Array.isArray(value)
      ? value
      : CoercionUtils.toString(value).split(/[\s,]+/);
    return [...new Set(list.map((entry) => CoercionUtils.toKey(entry)).filter(Boolean).map((entry) => TenantIdentity.host(entry, 'host alias')))];
  }
}
