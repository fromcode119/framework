import { CoercionUtils } from '@core/utils/coercion-utils';
import { TenantState } from '@core/enums/tenant-state.enum';
import { TenantVisibility } from '@core/enums/tenant-visibility.enum';
import { TenantEnvironment } from '@core/enums/tenant-environment.enum';
import { TenantKind } from '@core/tenant/tenant-kind';
import { TenantHostRole } from '@core/tenant/tenant-host-role';
import { TenantHostPlugins } from '@core/tenant/tenant-host-plugins';
import { SitePublicAddress } from '@core/tenant/site-public-address';

/**
 * One tenant.
 *
 * A data CLASS rather than an interface because the host matching and the active check are
 * behaviour that belongs with the data instead of being repeated at every call site.
 */
export class TenantRecord {

  readonly id: string;
  readonly slug: string;
  readonly primaryHost: string;
  readonly hostAliases: string[];
  readonly state: string;
  readonly kind: TenantKind;
  /** Whether the site is open to the public. A different axis from `state` — see TenantVisibility. */
  readonly visibility: TenantVisibility;
  /** Whether the site may reach the outside world at all. A third axis — see TenantEnvironment. */
  readonly environment: TenantEnvironment;
  /** Workspace only: the appearance its domain is locked to; `''` = the default console. */
  readonly appearance: string;
  /**
   * What each host answers with, where the operator has said. Host -> role.
   *
   * A host absent from this map takes the tenant's own default. Nothing is ever inferred from the
   * NAME of a host — see {@link TenantHostRole} for the magic this replaced.
   */
  readonly hostRoles: Readonly<Record<string, string>>;
  /**
   * The extension each api host answers at its root, where the operator bound one. Host -> plugin slug.
   * Read through {@link rootPluginFor}, which only honours it on a host whose role is the api.
   */
  readonly hostPlugins: Readonly<Record<string, string>>;
  /**
   * The path on this tenant's storefront hosts where its console answers (`/admin`, `/backend`);
   * `''` = none, the console lives only on its admin-role hosts. Set on the site's form.
   */
  readonly consolePath: string;
  /** Where the site is shown when it lives under a path of another site; null = on its own hosts. */
  readonly publicAddress: SitePublicAddress | null;
  /** The circle this site belongs to; `''` = the site is on its own. */
  readonly circleId: string;

  private constructor(input: {
    id: string; slug: string; primaryHost: string; hostAliases: string[]; state: string; kind: TenantKind;
    visibility: TenantVisibility; environment: TenantEnvironment; appearance: string;
    hostRoles: Record<string, string>; hostPlugins: Record<string, string>; consolePath: string; publicAddress: SitePublicAddress | null; circleId: string;
  }) {
    this.id = input.id;
    this.slug = input.slug;
    this.primaryHost = input.primaryHost;
    this.hostAliases = input.hostAliases;
    this.state = input.state;
    this.kind = input.kind;
    this.visibility = input.visibility;
    this.environment = input.environment;
    this.appearance = input.appearance;
    this.hostRoles = Object.freeze({ ...input.hostRoles });
    this.hostPlugins = Object.freeze({ ...input.hostPlugins });
    this.consolePath = input.consolePath;
    this.publicAddress = input.publicAddress;
    this.circleId = input.circleId;
  }

  get isWorkspace(): boolean {
    return this.kind.isWorkspace;
  }

  /**
   * What this host answers with: the declared role, or this tenant's own default.
   *
   * THE HOSTNAME IS NEVER READ. A host used to become the api by starting with `api.`, which meant a
   * shop alias called `api.shop.com` silently stopped serving the shop and nothing said why. The
   * role is now something an operator sets and can see.
   */
  roleFor(host: string): TenantHostRole {
    const normalized = String(host ?? '').trim().toLowerCase();
    const declared = TenantHostRole.find(this.hostRoles[normalized]);
    const isPrimary = normalized === this.primaryHost.trim().toLowerCase();
    const redirectsToItself = declared === TenantHostRole.REDIRECT && isPrimary;
    // Only a SITE sells workspaces, and its primary host is its own address: the customers' console is
    // always one of its aliases.
    const misplacedCustomerConsole = declared === TenantHostRole.CUSTOMER_CONSOLE && (isPrimary || this.isWorkspace);
    return declared && !redirectsToItself && !misplacedCustomerConsole ? declared : TenantHostRole.defaultFor(this.isWorkspace);
  }

  /**
   * The slug of the extension this host answers at its root, or `''` for none.
   *
   * Only an api host has one: the binding is read from what the operator set, and a host that is not
   * (or is no longer) the api answers nothing of the kind.
   */
  rootPluginFor(host: string): string {
    const normalized = String(host ?? '').trim().toLowerCase();
    if (this.roleFor(normalized) !== TenantHostRole.API) return '';
    return this.hostPlugins[normalized] ?? '';
  }

  /** The hosts DECLARED to answer as the api, for device and app traffic. */
  apiHosts(): string[] {
    return this.hosts().filter((host) => this.roleFor(host) === TenantHostRole.API);
  }

  /** The hosts DECLARED to answer as this tenant's console. */
  adminHosts(): string[] {
    return this.hosts().filter((host) => this.roleFor(host) === TenantHostRole.ADMIN);
  }

  /** The hosts DECLARED to answer as the one console of the workspaces this site sells. */
  customerConsoleHosts(): string[] {
    return this.hosts().filter((host) => this.roleFor(host) === TenantHostRole.CUSTOMER_CONSOLE);
  }

  /** The hosts that serve this tenant's storefront, primary first — by role, never by name. */
  storefrontHosts(): string[] {
    return this.hosts().filter((host) => this.roleFor(host) === TenantHostRole.STOREFRONT);
  }

  get isActive(): boolean {
    return this.state === TenantState.ACTIVE.value;
  }

  /** Put away with everything on it kept. Its address answers with the closed page (`TenantState.ARCHIVED`). */
  get isArchived(): boolean {
    return this.state === TenantState.ARCHIVED.value;
  }

  /** Whether an anonymous visitor may read this site. A suspended site is never readable. */
  get isReadable(): boolean {
    return this.isActive && this.visibility.isReadable;
  }

  /** Whether search engines may index it. Only an active, PUBLIC site is. */
  get isIndexable(): boolean {
    return this.isActive && this.visibility.isIndexable;
  }

  /** The address people know this tenant by: where it is shown, else its own primary host; `''` for neither. */
  get address(): string {
    return this.publicAddress?.toString() ?? this.primaryHost;
  }

  /**
   * Every host that resolves to this tenant: lowercased, deduped, primary first. A site shown under a path of
   * another site may have none of its own, and then goes by its name inside the platform.
   */
  hosts(): string[] {
    const all = [this.primaryHost, ...this.hostAliases]
      .map((host) => String(host ?? '').trim().toLowerCase())
      .filter((host) => host.length > 0);
    if (!all.length && this.publicAddress && !this.isWorkspace) return [SitePublicAddress.innerHostOf(this.slug)];
    return [...new Set(all)];
  }

  /**
   * Hydrates from a RAW framework row.
   *
   * `_system_tenants` is a system table read through the raw database manager, which does NOT
   * denormalize — only DatabaseContextProxy does that, and only for plugin code. So the keys here
   * are the real snake_case COLUMN names. One canonical name, never a camel/snake dual read.
   */
  static from(row: Record<string, unknown>): TenantRecord {
    const id = CoercionUtils.toString(row?.id);
    if (!id) {
      throw new Error('TenantRecord.from: row has no id; refusing to build an unidentified tenant.');
    }
    return new TenantRecord({
      id,
      slug: CoercionUtils.toString(row?.slug),
      primaryHost: CoercionUtils.toString(row?.primary_host),
      hostAliases: TenantRecord.parseAliases(row?.host_aliases),
      state: CoercionUtils.toString(row?.state),
      // Migration 027 stamps every row; a blank here can only be a row read before it ran, and
      // `site` is that migration's declared default — mirrored, not invented.
      kind: TenantKind.parse(row?.kind) ?? TenantKind.SITE,
      // Migration 039 stamps every row, and sets every tenant that existed at upgrade time to
      // `public` — they were serving before this column existed and go on serving. A blank can only
      // be a row read before that ran; PRIVATE is the column's declared default, mirrored here and
      // deliberately the closed answer rather than the open one.
      visibility: TenantVisibility.find(row?.visibility) ?? TenantVisibility.PRIVATE,
      // Migration 044 stamps every row, and its declared default is `production` — every site that
      // existed before this column did was live and goes on sending. A blank can only be a row read
      // before that ran, so PRODUCTION is mirrored here rather than invented. Unlike visibility, the
      // safe direction is the permissive one: silently muting a working shop's order confirmations
      // would go unnoticed for days.
      environment: TenantEnvironment.find(row?.environment) ?? TenantEnvironment.PRODUCTION,
      appearance: CoercionUtils.toString(row?.appearance),
      hostRoles: TenantRecord.parseHostRoles(row?.host_roles),
      // Migration 086 adds it nullable; NULL means no host is bound to an extension.
      hostPlugins: TenantHostPlugins.parse(row?.host_plugins),
      // Migration 067 adds it nullable; NULL means no console path, exactly as before it existed.
      consolePath: CoercionUtils.toString(row?.console_path),
      // Migration 096 adds it nullable; NULL means the site is shown on its own hosts.
      publicAddress: SitePublicAddress.read(row?.public_address),
      // Migration 079 adds it nullable; NULL means the site is on its own.
      circleId: CoercionUtils.toString(row?.circle_id),
    });
  }

  /**
   * A malformed alias list yields an EMPTY list, never a match-anything. A tenant that silently
   * claimed every host would route another customer's traffic straight into it.
   */
  private static parseAliases(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((entry) => CoercionUtils.toString(entry));
    const raw = CoercionUtils.toString(value);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((entry) => CoercionUtils.toString(entry));
    } catch {
      return [];
    }
  }

  /**
   * The declared host roles, host -> role. JSONB on some dialects, JSON text on others.
   *
   * A role nobody recognises is DROPPED rather than kept: an unknown value would otherwise fall
   * through `roleFor` to the default anyway, and keeping it in the map would show the operator a
   * setting that does nothing. Hosts are lower-cased here so the lookup never has to guess.
   */
  private static parseHostRoles(value: unknown): Record<string, string> {
    const source = TenantRecord.readRoleObject(value);
    const roles: Record<string, string> = {};

    for (const [host, role] of Object.entries(source)) {
      const key = CoercionUtils.toString(host).trim().toLowerCase();
      const member = TenantHostRole.find(role);
      if (key && member) roles[key] = String(member.value);
    }

    return roles;
  }

  private static readRoleObject(value: unknown): Record<string, unknown> {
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
}
