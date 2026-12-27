import { ISettingScreen } from '@core/settings/interfaces/setting-screen.interface';

/**
 * Where the console shows a setting, and the words it shows it under.
 *
 * A setting that is not here has no row a person can open. The assistant does not write one of those:
 * nobody could see what it changed, or change it back.
 */
export class SettingScreens {
  private static readonly ALL: Readonly<Record<string, ISettingScreen>> = {
    ...SettingScreens.on('/settings/general', 'settings.general', {
      platform_name: 'platformName', marketplace_url: 'marketplaceUrl', domain_aliases: 'domainAliases', timezone: 'systemTimezone',
      time_format: 'timeFormat', notification_email: 'notificationEmail', notification_email_cc: 'notificationCcEmails',
      email_notifications: 'emailTelemetry', signup_email_branded: 'brandedSignUpEmail', signup_email_subject: 'subject',
      signup_email_greeting: 'greeting', signup_email_title: 'heading', signup_email_message: 'message', signup_email_button_label: 'button',
      signup_email_fallback_label: 'linkLine', signup_email_ignore_message: 'closingLine', signup_email_footer_text: 'footer',
      frontend_auth_enabled: 'frontendAuthentication', frontend_registration_enabled: 'frontendRegistration', signup_page_path: 'signupPagePath',
      signup_phone_field: 'signupPhoneField', signup_birth_date_field: 'signupBirthDateField', app_auth_enabled: 'appAuthentication',
      app_registration_enabled: 'appRegistration', app_anonymous_enabled: 'appAnonymous', account_section_order: 'accountSectionOrder',
    }),
    ...SettingScreens.on('/settings/localization', 'settings.localization', {
      default_locale: 'systemDefaultLocale', admin_default_locale: 'adminDefaultLocale', frontend_default_locale: 'frontendDefaultLocale',
      locale_url_strategy: 'localeUrlStrategy', default_locale_only_paths: 'defaultLocaleOnlyPaths', country: 'country',
      measurement_system: 'measurementSystem',
    }),
    ...SettingScreens.on('/settings/routing', 'settings.routing', {
      routing_home_target: 'rootRoute',
    }),
    ...SettingScreens.on('/settings/security', 'settings.security', {
      edge_under_attack: 'underAttackMode', edge_blocked_countries: 'blockedCountries', edge_challenged_countries: 'challengedCountries',
      edge_blocked_addresses: 'blockedAddresses', edge_block_attack_patterns: 'blockAttackPatterns', edge_blocked_paths: 'blockedPaths',
      edge_blocked_user_agents: 'blockedTools', edge_scanner_ban_after: 'stopScannerAfter', edge_scanner_ban_minutes: 'stopScannerMinutes',
      edge_rate_limit_per_minute: 'visitorRequestsPerMinute', edge_challenge_clearance_minutes: 'browserCheckValidMinutes',
      edge_challenge_exempt_paths: 'browserCheckExemptPaths', auth_lockout_threshold: 'failedLoginsBeforeLockout',
      auth_lockout_window_minutes: 'failedLoginWindowMinutes', auth_lockout_duration_minutes: 'lockoutDurationMinutes',
      auth_lockout_address_threshold: 'failedLoginsPerAddress', auth_password_reset_limit: 'passwordResetLimit',
      auth_captcha_enabled: 'requireCaptchaAfterRepeatedFailures', auth_captcha_threshold: 'failedLoginsBeforeCaptcha',
      auth_session_duration_minutes: 'loginSessionDurationMinutes', app_session_duration_minutes: 'appSessionDurationMinutes', two_factor_enabled: 'twoFactorSecurity',
      auth_security_notifications: 'securityNotificationEmails', rate_limit_max: 'rateLimitMaxRequests',
      rate_limit_max_authenticated: 'rateLimitSignedInRequests', rate_limit_max_internal: 'rateLimitInternalServiceRequests',
      rate_limit_internal_clients: 'internalServiceClients', trusted_relays: 'trustedRelays', rate_limit_window: 'rateLimitWindowMilliseconds',
      plugin_db_calls_per_minute: 'pluginDatabaseCallsPerMinute', contact_detail_protection: 'hideContactDetails',
      auth_password_min_length: 'minimumPasswordLength', auth_password_require_uppercase: 'requireAnUppercaseLetter',
      auth_password_require_lowercase: 'requireALowercaseLetter', auth_password_require_number: 'requireANumber',
      auth_password_require_symbol: 'requireASymbol', auth_password_history: 'passwordHistoryReuseBlocked',
      auth_password_breach_check: 'checkAgainstKnownBreaches', auth_password_reset_token_minutes: 'passwordResetLinkLifetimeMinutes',
      auth_email_change_token_minutes: 'emailChangeLinkLifetimeMinutes', audit_db_write_excluded_tables: 'tablesExcludedFromWriteAuditing',
    }),
  };

  static of(key: string): ISettingScreen | undefined {
    return Object.hasOwn(SettingScreens.ALL, key) ? SettingScreens.ALL[key] : undefined;
  }

  private static on(path: string, words: string, names: Record<string, string>): Record<string, ISettingScreen> {
    return Object.fromEntries(Object.entries(names).map(([key, name]) => [key, { path, nameKey: `${words}.${name}` }]));
  }
}
