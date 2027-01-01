import { RouteConstants } from '@core/constants/route.constants';
import { OAuthPathConstants } from '@core/constants/oauth-path.constants';

export class AppPathConstants {
  /** File names an appearance's built `dist/` exposes under its `/ui/` asset route. */
  static readonly APPEARANCE_ASSETS = {
    UI_SEGMENT: 'ui',
    BUNDLE: 'bundle.js',
    STYLESHEET: 'appearance.css',
  } as const;

  static readonly AUTH = {
    LOGIN: '/login',
    SETUP: '/setup',
    REGISTER: '/register',
    FORGOT_PASSWORD: '/forgot-password',
    RESET_PASSWORD: '/reset-password',
    VERIFY_EMAIL: '/verify-email',
    VERIFY_EMAIL_CHANGE: '/verify-email-change',
    /** The phone number and birth date the sign-up form asks for, after a sign-in through a provider. */
    YOUR_DETAILS: '/your-details',
    /** The email address, after a sign-in through a provider that gave none: `/your-email/<provider>`. */
    YOUR_EMAIL: '/your-email',
    /** An outside app asking for access to this site — see `OAuthPathConstants`. */
    OAUTH_AUTHORIZE: OAuthPathConstants.AUTHORIZE_PAGE,
    /**
     * Pages drawn WITHOUT the console around them. The consent page is one: it asks the api itself
     * whether the person is signed in and sends them to sign-in with a way back, because the console's
     * own redirect to the sign-in page would drop the app's request.
     */
    PUBLIC: [
      '/login',
      '/setup',
      '/forgot-password',
      '/reset-password',
      OAuthPathConstants.AUTHORIZE_PAGE,
    ] as const,
  } as const;

  /** Frontend (storefront) app routes referenced from other apps (e.g. admin linking to self-service). */
  static readonly FRONTEND = {
    ACCOUNT: '/account',
    /** The email preferences page every message links to; the signed token in its query names the address. */
    EMAIL_PREFERENCES: '/unsubscribe',
  } as const;

  static readonly ADMIN = {
    ROOT: '/',
    MINIMAL: '/intelligence',
    ACTIVITY: '/activity',
    /** The person's own account with the site whose customers' console this is (`accountHost`). */
    ACCOUNT: '/account',
    JOBS: '/jobs',
    EMAILS: '/emails',
    EMAILS_CATALOG: '/emails/catalog',
    ACTIVITY_FILTER: (query: Record<string, string | number | boolean | undefined | null>) =>
      AppPathConstants.withQuery('/activity', query),
    MEDIA: {
      ROOT: '/media',
    },
    ADMIN: {
      BASE: RouteConstants.SEGMENTS.ADMIN_BASE,
    },
    AUTH: AppPathConstants.AUTH,
    USERS: {
      ROOT: '/users',
      LIST: '/users',
      NEW: '/users/new',
      DETAIL: (id: string | number) => `/users/${id}`,
      EDIT: (id: string | number) => `/users/${id}/edit`,
      ROLES: (id: string | number) => `/users/${id}/roles`,
      SECURITY: (id: string | number) => `/users/${id}/security`,
      AUTH_ACTIVITY: (id: string | number) => AppPathConstants.withFragment(`/users/${id}/security`, 'auth-activity'),
      ROLE_LIST: '/users/roles',
      ROLE_NEW: '/users/roles/new',
      ROLE_EDIT: (slug: string) => `/users/roles/${slug}/edit`,
      PERMISSIONS: '/users/permissions',
      PERMISSIONS_NEW: '/users/permissions/new',
    },
    PEOPLE: {
      ROOT: '/users/people',
      LIST: '/users/people',
      /** The site's person fields — declared here, filled per person on the person's page. */
      FIELDS: '/users/people/fields',
      DETAIL: (id: string | number) => `/users/people/${id}`,
    },
    PLUGINS: {
      ROOT: '/plugins',
      INSTALLED: '/plugins/installed',
      HEALTH: '/plugins/health',
      EVENTS: '/plugins/events',
      MARKETPLACE: '/plugins/marketplace',
      MARKETPLACE_DETAIL: (slug: string) => `/plugins/marketplace/${slug}`,
      // Under `installed/`, never straight under `/plugins/`: the admin's own pages there (`installed`,
      // `health`, `marketplace`) are static routes, which win over a slug — so a plugin whose slug
      // matched one of them could never open its own page. `/plugins/<slug>` still resolves for
      // every other slug, so existing links keep working.
      DETAIL: (slug: string) => `/plugins/installed/${slug}`,
      SETTINGS: (slug: string) => `/plugins/installed/${slug}/settings`,
      SETTINGS_TAB: (slug: string) => AppPathConstants.withQuery(`/plugins/installed/${slug}`, { tab: 'settings' }),
    },
    SETTINGS: {
      ROOT: '/settings',
      GENERAL: '/settings/general',
      INTEGRATIONS: '/settings/integrations',
      INTEGRATIONS_BY_TYPE: (type: string) => AppPathConstants.withQuery('/settings/integrations', { type }),
      LOCALIZATION: '/settings/localization',
      APPEARANCE: '/settings/appearance',
      ROUTING: '/settings/routing',
      REDIRECTS: '/settings/redirects',
      FEATURES: '/settings/who-sees-what',
      SECURITY: '/settings/security',
      PERSONAL_DATA: '/settings/personal-data',
      INFRASTRUCTURE: '/settings/infrastructure',
      BACKUPS: '/settings/backups',
      UPDATES: '/settings/updates',
      FRAMEWORK: '/settings/framework',
    },
    /**
     * External appearance runtime assets, served by the admin appearance asset route
     * (`/appearances/<id>/ui/<file>`). The id is URL-encoded — callers pass a raw appearance id.
     */
    APPEARANCES: {
      ROOT: RouteConstants.SEGMENTS.APPEARANCES,
      UI_BUNDLE: (id: string) => AppPathConstants.appearanceAsset(id, AppPathConstants.APPEARANCE_ASSETS.BUNDLE),
      UI_STYLESHEET: (id: string) => AppPathConstants.appearanceAsset(id, AppPathConstants.APPEARANCE_ASSETS.STYLESHEET),
      /** Any other file the appearance ships in its `ui/` folder — its icon, say. */
      UI_ASSET: (id: string, file: string) => AppPathConstants.appearanceAsset(id, file),
    },
    /** Tenant provisioning — platform admins only. */
    SITES: {
      ROOT: '/sites',
      NEW: '/sites/new',
      IMPORT: '/sites/import',
      CIRCLES: '/sites/circles',
      DETAIL: (id: string) => `/sites/${encodeURIComponent(id)}`,
    },
    /** TLS certificates for every host the platform serves — platform admins only. */
    CERTIFICATES: {
      ROOT: '/certificates',
    },
    /** Sources — the framework's own repository-tracking screen. */
    SOURCES: {
      ROOT: '/sources',
    },
    THEMES: {
      ROOT: '/themes',
      INSTALLED: '/themes/installed',
      MARKETPLACE: '/themes/marketplace',
      DETAIL: (slug: string) => `/themes/${slug}`,
      MARKETPLACE_DETAIL: (slug: string) => `/themes/marketplace/${slug}`,
      SETTINGS_TAB: (slug: string) => AppPathConstants.withQuery(`/themes/${slug}`, { tab: 'settings' }),
    },
  } as const;

  private static appearanceAsset(id: string, file: string): string {
    const segments = [
      RouteConstants.SEGMENTS.APPEARANCES,
      encodeURIComponent(String(id || '')),
      AppPathConstants.APPEARANCE_ASSETS.UI_SEGMENT,
      file,
    ];
    return segments.join('/').replace(/\/{2,}/g, '/');
  }

  private static withFragment(path: string, fragment: string): string {
    return `${path}#${fragment}`;
  }

  private static withQuery(
    path: string,
    query: Record<string, string | number | boolean | undefined | null>,
  ): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      params.set(key, String(value));
    }
    const qs = params.toString();
    return qs ? `${path}?${qs}` : path;
  }
}
