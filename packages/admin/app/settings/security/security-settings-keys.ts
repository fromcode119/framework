import { SystemConstants } from '@fromcode119/core/client';

/**
 * Every setting the Security screen owns, in one list.
 *
 * The page reads this list to build its form and writes the same list back, so a control can never
 * exist without its value being loaded, and a value can never be loaded and then dropped on save —
 * the shape of failure that made "Update Security" report success while never sending the key.
 *
 * Writability is the REGISTRY's answer (`SystemSettingRegistry.writableKeys()`), not a hand-written
 * list in the controller; a key it does not declare comes back as a 400 naming the key rather than
 * being silently dropped.
 *
 * Every key here is SITE-scoped, which is why this whole screen is gated by `SettingsPageScope`: with
 * no site selected the API refuses the save, and offering the form would lose all of them at once.
 */
export class SecuritySettingsKeys {
  static readonly ALL: readonly string[] = [
    SystemConstants.META_KEY.TWO_FACTOR_ENABLED,
    SystemConstants.META_KEY.CONTACT_DETAIL_PROTECTION,
    SystemConstants.META_KEY.AUTH_SESSION_DURATION,
    SystemConstants.META_KEY.APP_SESSION_DURATION,
    SystemConstants.META_KEY.AUTH_SECURITY_NOTIFICATIONS,
    SystemConstants.META_KEY.RATE_LIMIT_MAX,
    SystemConstants.META_KEY.RATE_LIMIT_MAX_AUTHENTICATED,
    SystemConstants.META_KEY.RATE_LIMIT_MAX_INTERNAL,
    SystemConstants.META_KEY.RATE_LIMIT_INTERNAL_CLIENTS,
    SystemConstants.META_KEY.TRUSTED_RELAYS,
    SystemConstants.META_KEY.EDGE_UNDER_ATTACK,
    SystemConstants.META_KEY.EDGE_CHALLENGE_CLEARANCE_MINUTES,
    SystemConstants.META_KEY.EDGE_CHALLENGE_EXEMPT_PATHS,
    SystemConstants.META_KEY.EDGE_CHALLENGE_TITLE,
    SystemConstants.META_KEY.EDGE_CHALLENGE_MESSAGE,
    SystemConstants.META_KEY.EDGE_BUSY_TITLE,
    SystemConstants.META_KEY.EDGE_BUSY_MESSAGE,
    SystemConstants.META_KEY.EDGE_RATE_LIMIT_PER_MINUTE,
    SystemConstants.META_KEY.EDGE_BLOCK_ATTACK_PATTERNS,
    SystemConstants.META_KEY.EDGE_BLOCKED_PATHS,
    SystemConstants.META_KEY.EDGE_BLOCKED_USER_AGENTS,
    SystemConstants.META_KEY.EDGE_SCANNER_BAN_AFTER,
    SystemConstants.META_KEY.EDGE_SCANNER_BAN_MINUTES,
    SystemConstants.META_KEY.EDGE_BLOCKED_COUNTRIES,
    SystemConstants.META_KEY.EDGE_CHALLENGED_COUNTRIES,
    SystemConstants.META_KEY.EDGE_BLOCKED_ADDRESSES,
    SystemConstants.META_KEY.EDGE_CONTROL_ADDRESS,
    SystemConstants.META_KEY.EDGE_CONTROL_PORT,
    SystemConstants.META_KEY.EDGE_ENROLLMENT_TOKEN_MINUTES,
    SystemConstants.META_KEY.EDGE_CERTIFICATE_HOURS,
    SystemConstants.META_KEY.EDGE_CA_INTERMEDIATE_DAYS,
    SystemConstants.META_KEY.RATE_LIMIT_WINDOW,
    SystemConstants.META_KEY.PLUGIN_DB_CALLS_PER_MINUTE,
    SystemConstants.META_KEY.AUDIT_DB_WRITE_EXCLUDED_TABLES,
    SystemConstants.META_KEY.AUTH_PASSWORD_MIN_LENGTH,
    SystemConstants.META_KEY.AUTH_PASSWORD_REQUIRE_UPPERCASE,
    SystemConstants.META_KEY.AUTH_PASSWORD_REQUIRE_LOWERCASE,
    SystemConstants.META_KEY.AUTH_PASSWORD_REQUIRE_NUMBER,
    SystemConstants.META_KEY.AUTH_PASSWORD_REQUIRE_SYMBOL,
    SystemConstants.META_KEY.AUTH_PASSWORD_HISTORY,
    SystemConstants.META_KEY.AUTH_PASSWORD_BREACH_CHECK,
    SystemConstants.META_KEY.AUTH_LOCKOUT_THRESHOLD,
    SystemConstants.META_KEY.AUTH_LOCKOUT_WINDOW_MINUTES,
    SystemConstants.META_KEY.AUTH_LOCKOUT_DURATION_MINUTES,
    SystemConstants.META_KEY.AUTH_LOCKOUT_ADDRESS_THRESHOLD,
    SystemConstants.META_KEY.AUTH_PASSWORD_RESET_LIMIT,
    SystemConstants.META_KEY.AUTH_CAPTCHA_ENABLED,
    SystemConstants.META_KEY.AUTH_CAPTCHA_THRESHOLD,
    SystemConstants.META_KEY.AUTH_PASSWORD_RESET_TOKEN_MINUTES,
    SystemConstants.META_KEY.AUTH_EMAIL_CHANGE_TOKEN_MINUTES,
  ];
}
