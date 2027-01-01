import { SiteRecord } from '@/lib/tenants/site-record';

/** The New/Edit site form's state — immutable; `with()` returns the next value. */
export class SiteFormValues {
  constructor(
    readonly slug: string,
    readonly id: string,
    readonly idFollowsSlug: boolean,
    readonly primaryHost: string,
    readonly hostAliases: string,
    /** Host -> role, for hosts where the operator chose one. Absent means this site's default. */
    readonly hostRoles: Record<string, string>,
    readonly state: string,
    readonly adminEmail: string,
    readonly theme: string,
    readonly plugins: string[],
    /** `site` or `workspace`; chosen once, at creation (T6). */
    readonly kind: string,
    readonly visibility: string,
    /** `production` or `non-production` — whether this site may email, pay, ship or run jobs. */
    readonly environment: string,
    /** Workspace only: appearance id, `''` = default console. */
    readonly appearance: string,
    /** Workspace only: the preset the operator picked, if any (it fills plugins + appearance, visibly). */
    readonly preset: string,
    /** Site only: the path on its own hosts where its console also answers, `''` for none. */
    readonly consolePath: string,
    /** Site only: the workspace preset each sign-up on this site gets, `''` for none. */
    readonly signupPreset: string = '',
    /** Site only: the domain those workspaces are addressed under (`<name>.<domain>`). */
    readonly signupDomain: string = '',
    /** Host -> the extension slug an api host answers at its root. Absent means the api itself. */
    readonly hostPlugins: Record<string, string> = {},
    /** Site only: a sold site is built first and its buyer sees it once it is opened. */
    readonly signupHeld: boolean = false,
    /** What the site tells its visitors while it is not open. */
    readonly holdingMessage: string = '',
    /** The step of the work shown to them, and the steps this site's theme offers (read only here). */
    readonly holdingStage: string = '',
    readonly holdingStages: Array<{ value: string; label: string }> = [],
    readonly holdingReadyAt: string = '',
    /** Site only: how many hours after sign-up a sold site is promised for; 0 for no promise. */
    readonly signupReadyHours: number = 0,
    /** Site only: a sold site is closed when its buyer's plan ends. */
    readonly signupCloses: boolean = false,
    readonly closedByPlan: boolean = false,
    /** Site only: the dates that do not count towards the promised day. */
    readonly signupDaysOff: string[] = [],
    /** Site only: where it is shown under a path of another site (`example.com/de`), `''` for its own hosts. */
    readonly publicAddress: string = '',
    /** Site only: how many days after that closing it is archived; 0 for never. */
    readonly signupArchiveDays: number = 0,
    readonly closedAt: string = '',
    readonly archivedAt: string = '',
  ) {}

  static empty(): SiteFormValues {
    // A new site is PRIVATE. The form shows the closed answer preselected, so publishing is
    // something somebody chooses rather than something that happens by not choosing.
    // A new site is PRODUCTION: every site created through this form is a real one, and a shop born
    // silently muted would not be noticed until a customer said an order confirmation never arrived.
    // The import path sets `non-production` explicitly instead of relying on this.
    return new SiteFormValues('', '', true, '', '', {}, 'active', '', '', [], 'site', 'private', 'production', '', '', '');
  }

  static fromSite(site: SiteRecord): SiteFormValues {
    return new SiteFormValues(site.slug, site.id, false, site.primaryHost, site.hostAliases.join(', '), site.hostRoles, site.state, '', site.theme ?? '', site.plugins, site.kind, site.visibility, site.environment, site.appearance, '', site.consolePath, site.signupWorkspace.preset, site.signupWorkspace.domain, site.hostPlugins, site.signupWorkspace.held, site.holdingMessage, site.holdingStage, site.holdingStages, site.holdingReadyAt, site.signupWorkspace.readyHours, site.signupWorkspace.closes, site.closedByPlan, site.signupWorkspace.daysOff, site.publicAddress, site.signupWorkspace.archiveDays, site.closedAt, site.archivedAt);
  }

  get isWorkspace(): boolean {
    return this.kind === 'workspace';
  }

  with(patch: Partial<SiteFormValues>): SiteFormValues {
    return new SiteFormValues(
      patch.slug ?? this.slug,
      patch.id ?? this.id,
      patch.idFollowsSlug ?? this.idFollowsSlug,
      patch.primaryHost ?? this.primaryHost,
      patch.hostAliases ?? this.hostAliases,
      patch.hostRoles ?? this.hostRoles,
      patch.state ?? this.state,
      patch.adminEmail ?? this.adminEmail,
      patch.theme ?? this.theme,
      patch.plugins ?? this.plugins,
      patch.kind ?? this.kind,
      patch.visibility ?? this.visibility,
      patch.environment ?? this.environment,
      patch.appearance ?? this.appearance,
      patch.preset ?? this.preset,
      patch.consolePath ?? this.consolePath,
      patch.signupPreset ?? this.signupPreset,
      patch.signupDomain ?? this.signupDomain,
      patch.hostPlugins ?? this.hostPlugins,
      patch.signupHeld ?? this.signupHeld,
      patch.holdingMessage ?? this.holdingMessage,
      patch.holdingStage ?? this.holdingStage,
      patch.holdingStages ?? this.holdingStages,
      patch.holdingReadyAt ?? this.holdingReadyAt,
      patch.signupReadyHours ?? this.signupReadyHours,
      patch.signupCloses ?? this.signupCloses,
      patch.closedByPlan ?? this.closedByPlan,
      patch.signupDaysOff ?? this.signupDaysOff,
      patch.publicAddress ?? this.publicAddress,
      patch.signupArchiveDays ?? this.signupArchiveDays,
      patch.closedAt ?? this.closedAt,
      patch.archivedAt ?? this.archivedAt,
    );
  }

  /** The declared roles, narrowed to the hosts currently in the form. */
  get declaredRoles(): Record<string, string> {
    const hosts = new Set([this.primaryHost.trim().toLowerCase(), ...this.aliasList.map((h) => h.toLowerCase())]);
    return Object.fromEntries(
      Object.entries(this.hostRoles).filter(([host]) => hosts.has(host.toLowerCase())),
    );
  }

  /**
   * The extension bound to each api host, narrowed to hosts still in the form whose chosen role is the
   * api: a binding left behind by a removed host, or by a host switched to another role, would describe
   * nothing and spring back to life the day the name or the role came back.
   */
  get declaredPlugins(): Record<string, string> {
    const roles = this.declaredRoles;
    return Object.fromEntries(
      Object.entries(this.hostPlugins).filter(([host, slug]) => slug && roles[host.toLowerCase()] === 'api'),
    );
  }

  get aliasList(): string[] {
    return this.hostAliases.split(/[\s,]+/).map((entry) => entry.trim()).filter(Boolean);
  }

  /** The create payload. */
  toCreatePayload(): Record<string, unknown> {
    return {
      slug: this.slug.trim(), id: this.id.trim() || undefined, primaryHost: this.primaryHost.trim(), hostAliases: this.aliasList,
      // What each host serves is picked on the New site form too; without this a host set to redirect
      // (www -> the primary host) was created serving the storefront instead.
      hostRoles: this.declaredRoles,
      hostPlugins: this.declaredPlugins,
      adminEmail: this.adminEmail.trim() || undefined, theme: this.isWorkspace ? undefined : (this.theme || undefined), plugins: this.plugins,
      kind: this.kind, visibility: this.visibility, environment: this.environment, appearance: this.isWorkspace ? this.appearance : undefined, preset: this.isWorkspace && this.preset ? this.preset : undefined,
      consolePath: this.isWorkspace ? undefined : (this.consolePath.trim() || undefined),
      publicAddress: this.isWorkspace ? undefined : (this.publicAddress.trim() || undefined),
    };
  }

  /** The identity-only patch a detail page sends. */
  toUpdatePayload(): Record<string, unknown> {
    return {
      slug: this.slug.trim(),
      primaryHost: this.primaryHost.trim(),
      hostAliases: this.aliasList,
      // Only roles for hosts that still exist: a role left behind by a removed host would describe
      // nothing, and would spring back to life the day somebody re-used that name.
      hostRoles: this.declaredRoles,
      // Always sent, `{}` included: an absent field means UNCHANGED on the server, so unbinding every
      // host has to be expressible.
      hostPlugins: this.declaredPlugins,
      state: this.state,
      visibility: this.visibility,
      environment: this.environment,
      // ENTITLEMENT — what this site may run — is edited on the Access tab and saved here. Their
      // SETTINGS are not: those live on each plugin's and the theme's own page, with this site
      // selected. Carrying both was what made this page a worse copy of pages that already exist.
      plugins: this.plugins,
      // Both kinds carry `appearance` now: a workspace's is the tenant row's kind lock, a site's is
      // its own `admin_appearance` setting — different persistence, same field here. Only a site
      // also has a storefront theme.
      appearance: this.appearance,
      // Sent as `''` when cleared, so emptying the field takes the console off the path. A workspace
      // is a console on its own hosts and takes none.
      ...(this.isWorkspace ? {} : {
        theme: this.theme,
        consolePath: this.consolePath.trim(),
        publicAddress: this.publicAddress.trim(),
        // Both cleared turns it off; the server refuses one without the other.
        signupWorkspace: { preset: this.signupPreset, domain: this.signupDomain.trim(), held: this.signupHeld, readyHours: this.signupReadyHours, closes: this.signupCloses, daysOff: this.signupDaysOff, archiveDays: this.signupArchiveDays },
        holdingMessage: this.holdingMessage,
        holdingReadyAt: this.holdingReadyAt,
        // Only where the theme has steps: the picker is not shown otherwise, so there is nothing to save.
        ...(this.holdingStages.length > 0 ? { holdingStage: this.holdingStage } : {}),
      }),
    };
  }

  /**
   * The identity an import/adopt uses (no plugins/theme: those come from the archive or the deployment).
   *
   * `kind` IS part of the identity and was missing here, so Adopt and Import could never succeed —
   * the server requires it ("site" or "workspace"), and both screens showed a Kind dropdown whose
   * value nothing ever sent. A control writing a value nothing reads is the bug this codebase is
   * least allowed to have, and it made adopting a deployment impossible from the admin.
   *
   * `appearance` rides along only for a workspace: the server refuses a site that names one, because
   * a site renders its theme and uses the shared admin.
   */
  toIdentity(): Record<string, unknown> {
    return {
      slug: this.slug.trim(),
      id: this.id.trim() || undefined,
      primaryHost: this.primaryHost.trim(),
      hostAliases: this.aliasList,
      kind: this.kind,
      // BOTH of these were shown and neither was sent. The import screen rendered "Visible to" and
      // "Environment" as ordinary controls, dropped them here, and the server then applied its own
      // defaults — so the form could read "Production" while the site it created was non-production.
      // A control that writes a value nothing reads is the thing this codebase is not allowed to
      // have, and on this screen the value decides whether a copy of a live shop can email its
      // customers.
      visibility: this.visibility,
      environment: this.environment,
      ...(this.isWorkspace ? { appearance: this.appearance } : {}),
    };
  }
}
