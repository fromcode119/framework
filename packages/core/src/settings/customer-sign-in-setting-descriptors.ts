import { SettingScope } from '@core/settings/enums/setting-scope.enum';
import { SystemConstants } from '@core/constants/system.constants';

/**
 * The customer sign-in and sign-up rows of {@link SystemSettingDescriptors} — Settings → General →
 * Frontend Auth. SITE-scoped: each site decides who may sign in and sign up, on its website and in the
 * apps it serves.
 */
export class CustomerSignInSettingDescriptors {
  static readonly ALL = {
    [SystemConstants.META_KEY.FRONTEND_AUTH_ENABLED]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: 'true', description: "Enable frontend auth flows.", group: "security" },
    },
    [SystemConstants.META_KEY.FRONTEND_REGISTRATION_ENABLED]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: 'true', description: "Allow new customer self-registration.", group: "security" },
    },
    // Where the sign-in page sends someone without an account. A site whose sign-up is a page of its own
    // (one that asks for more than an email) names it here.
    [SystemConstants.META_KEY.SIGNUP_PAGE_PATH]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: '', description: "Page where customers sign up (blank = /register).", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_PHONE_FIELD]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: 'off', description: "Phone number on the sign-up form: off, optional or required.", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_BIRTH_DATE_FIELD]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: 'off', description: "Birth date on the sign-up form: off, optional or required.", group: "security" },
    },
    // The same two switches for every request that is not the site's website — a native app the site
    // serves. They are separate because a site may close its website and still sign people up in its
    // app, and they exist at all so that no client can step around the site's choice by calling itself
    // something other than the website.
    [SystemConstants.META_KEY.APP_AUTH_ENABLED]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: 'true', description: "Enable sign-in flows for apps this site serves.", group: "security" },
    },
    [SystemConstants.META_KEY.APP_REGISTRATION_ENABLED]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: 'true', description: "Allow new customers to register from apps this site serves.", group: "security" },
    },
    // Whether an app may start someone without an account: the app gets an account with no email that
    // only that phone can sign in to, and the person can add an email or Google/Apple to it later. Off
    // until the site turns it on; it is sign-up, so it also needs app registration.
    [SystemConstants.META_KEY.APP_ANONYMOUS_ENABLED]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: 'false', description: "Let apps start people without an account (they can add one later).", group: "security" },
    },
    // An app renews its own sign-in while it is used, so this is how long one lasts unused.
    [SystemConstants.META_KEY.APP_SESSION_DURATION]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: '', description: "Minutes an app's sign-in lasts without the app being used (blank = the login session duration).", group: "security" },
    },
    // The order of the customer account menu: section keys (the `/account/<key>` address), comma
    // separated. Blank keeps every section where its plugin placed it; a listed key moves to the front.
    [SystemConstants.META_KEY.ACCOUNT_SECTION_ORDER]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: '', description: "Order of the customer account sections (comma-separated keys).", group: "security" },
    },
    // The sections this site leaves out of the customer account, by key. Blank offers every section.
    [SystemConstants.META_KEY.ACCOUNT_SECTIONS_HIDDEN]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: '', description: "Customer account sections this site does not offer (comma-separated keys).", group: "security" },
    },
    // Sign-up that also creates the person their own workspace. NOT writable by the site: creating
    // tenants is the platform's decision, so only the site's record in Platform → Sites writes these.
    [SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "Workspace preset each sign-up on this site gets (blank = none).", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_WORKSPACE_DOMAIN]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "Domain the sign-up workspaces are addressed under.", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_WORKSPACE_HELD]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "Sold sites are built first and shown to the buyer only when opened.", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_WORKSPACE_READY_HOURS]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "Hours after sign-up a site built first is promised for.", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_WORKSPACE_DAYS_OFF]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "Dates that do not count towards the day a site built first is promised for.", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_WORKSPACE_CLOSES]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: 'false', description: "Close a site sold at sign-up when its buyer's plan ends.", group: "security" },
    },
    [SystemConstants.META_KEY.SIGNUP_WORKSPACE_ARCHIVE_DAYS]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "Days after that closing a sold site is archived; nothing is deleted (blank = never).", group: "security" },
    },
    [SystemConstants.META_KEY.HOLDING_READY_AT]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "When a site that is not open yet is promised to be ready.", group: "security" },
    },
    [SystemConstants.META_KEY.HOLDING_MESSAGE]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "What visitors of a site that is not open yet are told.", group: "security" },
    },
    [SystemConstants.META_KEY.HOLDING_STAGE]: {
      scope: SettingScope.SITE, writable: false, exposed: false,
      seed: { value: '', description: "The step of the work a site that is not open yet is at.", group: "security" },
    },
    // On the tenant a sign-up created: which site sold it and to whom. Written only by the platform.
    [SystemConstants.META_KEY.WORKSPACE_SALE]: { scope: SettingScope.SITE, writable: false, exposed: false },
  };
}
