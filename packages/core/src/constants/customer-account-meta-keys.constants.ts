/**
 * The customer account's system settings — Settings → General → Customer sign-in. Spread into
 * `SystemMetaKeys.ALL`.
 */
export class CustomerAccountMetaKeys {
  static readonly ALL = {
    FRONTEND_AUTH_ENABLED: 'frontend_auth_enabled',
    FRONTEND_REGISTRATION_ENABLED: 'frontend_registration_enabled',
    /** The page of this site where people sign up, when it is not the framework's `/register`. Blank = `/register`. */
    SIGNUP_PAGE_PATH: 'signup_page_path',
    /** Whether the sign-up form asks for a phone number and a birth date: `off`, `optional` or `required`. */
    SIGNUP_PHONE_FIELD: 'signup_phone_field',
    SIGNUP_BIRTH_DATE_FIELD: 'signup_birth_date_field',
    /** The logo and pictures shown beside the sign-up form; what the media picker hands back. Blank = the form alone. */
    SIGNUP_PAGE_LOGO: 'signup_page_logo',
    SIGNUP_PAGE_IMAGES: 'signup_page_images',
    APP_AUTH_ENABLED: 'app_auth_enabled',
    APP_REGISTRATION_ENABLED: 'app_registration_enabled',
    APP_ANONYMOUS_ENABLED: 'app_anonymous_enabled',
    /** How many minutes an app's sign-in lasts without the app being used. Blank = the login session duration. */
    APP_SESSION_DURATION: 'app_session_duration_minutes',
    /** The customer account menu order: section keys (the `/account/<key>` address), comma separated. */
    ACCOUNT_SECTION_ORDER: 'account_section_order',
    /** The customer account sections this site does not offer: section keys, comma separated. */
    ACCOUNT_SECTIONS_HIDDEN: 'account_sections_hidden',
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
    /** A sold site is built by its seller first: the buyer sees it only once it is opened. */
    SIGNUP_WORKSPACE_HELD: 'signup_workspace_held',
    /** How many hours after sign-up a site built first is promised for. Blank or 0 = no date is promised. */
    SIGNUP_WORKSPACE_READY_HOURS: 'signup_workspace_ready_hours',
    /** The dates nobody works, comma separated (`2026-12-25`): the promised day moves on by one for each it would run through. */
    SIGNUP_WORKSPACE_DAYS_OFF: 'signup_workspace_days_off',
    /** Close a site sold at sign-up when its buyer's plan here ends, and open it again when they take one. */
    SIGNUP_WORKSPACE_CLOSES: 'signup_workspace_closes',
    /** How many days after that closing the site is archived. Blank or 0 = it stays closed and is never archived. */
    SIGNUP_WORKSPACE_ARCHIVE_DAYS: 'signup_workspace_archive_days',
    /** What a closed site's visitors are told, such as what is being worked on. Blank = the framework's own line. */
    HOLDING_MESSAGE: 'holding_message',
    /** The step of the work a closed site is at, one of those its theme names (`holdingPage.stages`). Blank = the theme's first. */
    HOLDING_STAGE: 'holding_stage',
    /** When a closed site is promised to be ready, as an ISO moment. Blank = no date is shown. */
    HOLDING_READY_AT: 'holding_ready_at',
  } as const;
}
