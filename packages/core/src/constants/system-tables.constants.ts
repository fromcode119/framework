/**
 * Every physical table the framework owns, by role.
 *
 * Split out of `SystemConstants`, which had grown to 656 lines — two large maps and a page of
 * unrelated limits in one file. The names are reached as `SystemConstants.TABLE.*` exactly as before:
 * this holds the literal, `SystemConstants` names it, and no call site changes.
 *
 * `as const` is load-bearing. Several places derive types from these values (a settings key union, a
 * scoped-table check); widen them to `string` and those derivations stop catching anything.
 */
export class SystemTables {
  static readonly ALL = {
    /**
     * The tenant registry. This is the table that RESOLVES tenancy, so it is the one table that is
     * never itself tenant-scoped and carries no row-level-security policy — it must be readable
     * before a tenant is known.
     */
    TENANTS: '_system_tenants',
    /** One account's access to one tenant. See TenantMembership — identity is global, access is not. */
    TENANT_MEMBERSHIPS: '_system_tenant_memberships',
    /**
     * Which plugins one tenant runs. INSTALLATION is platform-wide (`PLUGINS` below); only
     * ENABLEMENT is per tenant, because a tenant cannot put code on disk — it can only turn on code
     * the operator already installed.
     */
    TENANT_PLUGINS: '_system_tenant_plugins',
    /** Which theme one tenant renders with. Install is platform-wide (`THEMES`); only activation is per tenant. */
    TENANT_THEMES: '_system_tenant_themes',
    /**
     * One TLS certificate per exact host. Platform-level and never tenant-scoped: whatever terminates
     * TLS loads every host's certificate before a request exists, so there is no tenant to scope to.
     * `tenant_id` on the row is for display and cascade only.
     */
    CERTIFICATES: '_system_certificates',
    /**
     * Addresses the gateway stopped as scanners (Settings → Security → Stopped addresses): who, why,
     * until when, what they asked for. Platform-level like certificates — a stop covers every site.
     */
    EDGE_STOPS: '_system_edge_stops',
    /** The platform's authority for edges: its root and working certificates, keys encrypted. */
    EDGE_CA: '_system_edge_ca',
    /** Edges added to the platform (Settings → Security → Edges): identity, state, last contact. */
    EDGES: '_system_edges',
    /** One-time tokens for adding an edge — only their hash, with expiry and use. */
    EDGE_ENROLLMENTS: '_system_edge_enrollments',
    /** Every certificate issued to an edge, so a removed edge's certificates can be refused. */
    EDGE_CERTIFICATES: '_system_edge_certificates',
    /**
     * The account the platform holds with a certificate authority, one per directory URL.
     *
     * Registered once and reused forever. That is not an optimisation: authorities cap how many new
     * accounts one address may register in a window, so a deployment that registered per order would
     * eventually be refused for a reason that looks nothing like its cause.
     */
    ACME_ACCOUNTS: '_system_acme_accounts',
    /**
     * Challenge tokens awaiting validation. Written before an order is placed and read by the public
     * challenge route; the values are public by protocol, so nothing here is secret.
     */
    ACME_CHALLENGES: '_system_acme_challenges',
    /**
     * Permission to look at a site that is not published yet, handed from the admin to the site's
     * own host.
     *
     * PLATFORM-LEVEL, like the certificates table and for the same reason: the grant is minted on
     * the ADMIN host, bound to one site, and spent on THAT SITE'S host — three different requests,
     * only one of which is bound to the site it is about. A tenant-scoped table could not be read by
     * the first of them. `tenant_id` on the row is the binding, and it is checked on every read.
     *
     * Only hashes are stored. Neither the one-time grant nor the session that replaces it can be
     * read back out of the table, so a copy of the database is not a set of working preview links.
     */
    SITE_PREVIEW_GRANTS: '_system_site_preview_grants',
    USERS: 'users',
    ROLES: '_system_roles',
    /**
     * A SITE's own roles, beside the platform's `ROLES`. Row-level scoped (see TenantScopedTables), so a
     * site reads and writes only its own; the platform's roles stay on top — visible to every site,
     * editable only in platform scope, and winning over a site role of the same slug (see RoleCatalog).
     */
    SITE_ROLES: '_system_site_roles',
    PERMISSIONS: '_system_permissions',
    /** Who sees each feature on a site, where the site chose (Settings → Who sees what). */
    FEATURE_RULES: '_system_feature_rules',
    FEATURE_COMPARISONS: '_system_feature_comparisons',
    FEATURE_COMPARISON_PEOPLE: '_system_feature_comparison_people',
    PLUGINS: '_system_plugins',
    PLUGIN_SETTINGS: '_system_plugin_settings',
    THEMES: '_system_themes',
    SESSIONS: '_system_sessions',
    LOGS: '_system_logs',
    AUDIT_LOGS: '_system_audit_logs',
    NOTIFICATIONS: '_system_notifications',
    /** A person's devices that accept push messages from this site. */
    PUSH_SUBSCRIPTIONS: '_system_push_subscriptions',
    /** What each person agreed to be sent outside the site — texts, notifications — and when. */
    CHANNEL_CONSENTS: '_system_channel_consents',
    WEBHOOK_DELIVERIES: '_system_webhook_deliveries',
    /** Announced events a plugin listener failed to handle — visible and retryable, not swallowed. */
    EVENT_DELIVERIES: '_system_event_deliveries',
    /** Idempotency keys of effects that already ran, so a repeated event does its work once. */
    EVENT_DEDUPE: '_system_event_dedupe',
    /** Which erasures this database has had, so a restored backup gets the later ones again. */
    APPLIED_ERASURES: '_system_applied_erasures',
    /** Circles: groups of sites that share one account and one sign-in. A platform table. */
    SITE_CIRCLES: '_system_site_circles',
    /** Who administers every site of a circle, and the memberships that gave them. */
    CIRCLE_ADMINS: '_system_circle_admins',
    CIRCLE_ADMIN_GRANTS: '_system_circle_admin_grants',
    /** A circle's shared sign-ins, and the one-time codes that carry them between its hosts. */
    CIRCLE_SESSIONS: '_system_circle_sessions',
    CIRCLE_HANDOFFS: '_system_circle_handoffs',
    EMAIL_SUPPRESSIONS: '_system_email_suppressions',
    /** Every email sent, suppressed or failed, one row per recipient — the admin's Emails screen. */
    EMAIL_LOG: '_system_email_log',
    META: '_system_meta',
    MEDIA: 'media',
    MEDIA_FOLDERS: 'media_folders',
    RECORD_VERSIONS: '_system_record_versions',
    WEBHOOKS: '_system_webhooks',
    SCHEDULER_TASKS: '_system_scheduler_tasks',
    SCHEDULER_RUNS: '_system_scheduler_runs',
    PLUGIN_PLATFORM_SETTINGS: '_system_plugin_platform_settings',
    PLUGIN_CLAIMS: '_system_plugin_claims',
    PLUGIN_PLATFORM_HANDOFFS: '_system_plugin_platform_handoffs',
    PLUGIN_KEY_COUNTERS: '_system_plugin_key_counters',
    USERS_ROLES: '_system_users_roles',
    MIGRATIONS: '_system_migrations',
    PEOPLE: 'people',
    PERSON_RELATIONSHIPS: 'person_relationships',
    PEOPLE_ADDRESSES: 'people_addresses',
    PERSON_CATALOGS: 'person_catalogs',
    PERSON_FIELDS: 'person_fields',
    PERSON_FIELD_VALUES: 'person_field_values',
    // Private-file delivery. A SHARE is the send (files + message + policy defaults); a GRANT is one
    // recipient's access to it, carrying its own token so a single person can be revoked without
    // cutting off the others; the ACCESS LOG is the audit trail of what was actually opened.
    FILE_SHARES: '_system_file_shares',
    FILE_GRANTS: '_system_file_grants',
    FILE_ACCESS_LOG: '_system_file_access_log'
  } as const;
}
