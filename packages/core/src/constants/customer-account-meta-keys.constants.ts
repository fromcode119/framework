/**
 * The customer account's system settings — Settings → General → Customer sign-in. Spread into
 * `SystemMetaKeys.ALL`.
 */
export class CustomerAccountMetaKeys {
  static readonly ALL = {
    FRONTEND_AUTH_ENABLED: 'frontend_auth_enabled',
    FRONTEND_REGISTRATION_ENABLED: 'frontend_registration_enabled',
    APP_AUTH_ENABLED: 'app_auth_enabled',
    APP_REGISTRATION_ENABLED: 'app_registration_enabled',
    APP_ANONYMOUS_ENABLED: 'app_anonymous_enabled',
    /** The customer account menu order: section keys (the `/account/<key>` address), comma separated. */
    ACCOUNT_SECTION_ORDER: 'account_section_order',
    /**
     * Sign-up on this site also creates the new account its OWN workspace, from this preset (an installed
     * appearance's `workspace` block). Blank = sign-up creates an account only. Set by a platform admin
     * from the site's record, never by the site itself: it creates tenants on the platform.
     */
    SIGNUP_WORKSPACE_PRESET: 'signup_workspace_preset',
    /** On a site another site sold (WorkspaceSale), written before its theme seeds it; never edited. */
    WORKSPACE_SALE: 'workspace_sale',
    /** The domain those workspaces are addressed under: `<workspace>.<this domain>`. */
    SIGNUP_WORKSPACE_DOMAIN: 'signup_workspace_domain',
  } as const;
}
