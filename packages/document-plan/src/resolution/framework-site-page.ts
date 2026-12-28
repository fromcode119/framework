import { AccountRouteUtils, AppPathConstants, FileSharePageSlug, FrameworkPageRecipe, RouteConstants, SystemConstants } from '@fromcode119/core/client';
import { ServerApi } from '../server-api/server-api';
import { FrontendAuthUtils } from './frontend-auth-settings';
import { IDocumentCopy } from '../interfaces/document-copy.interface';
import { IFrameworkSitePageRoute } from '../interfaces/framework-site-page-route.interface';

/**
 * The page a site shows at a path the framework answers when its content has none: the sign-in pages, the
 * account, and the pages a link in an email opens (the email preferences, a confirmed address change, a shared
 * file).
 *
 * Signing in is the framework's flow, not the theme's: a theme that seeds a `login` page keeps it,
 * and one that seeds nothing still gets a working sign-in — rendered through the same islands document
 * as every other page, so the theme's header, footer and styles surround it. The page is a plain
 * content entry with a recipe; `FrameworkPageDesigns` (in `@fromcode119/react`) renders the recipe on
 * the server and in the browser.
 *
 * The switches the operator sets still apply: with storefront sign-in off, the sign-in paths are
 * not offered (404), and with registration off, neither is `/register`. A link from an email always
 * works, because it was sent to someone who already has an account, or who has no account at all.
 *
 * A share link is `/files/<token>`: the token is the credential, so the page is the content page `files`
 * (`FileSharePageSlug`) whatever the token, the document is drawn without it, never kept in a cache
 * (`isCredentialPath`) and never listed by a search engine. The panel reads the token from the address itself.
 */
export class FrameworkSitePage {
  private static readonly ROUTES: Record<string, IFrameworkSitePageRoute> = {
    [RouteConstants.SEGMENTS.LOGIN]: { recipe: FrameworkPageRecipe.LOGIN, titleKey: 'login', needsAuth: true, needsRegistration: false, listsProviders: true, reportsSignIn: false },
    [RouteConstants.SEGMENTS.REGISTER]: { recipe: FrameworkPageRecipe.REGISTER, titleKey: 'register', needsAuth: true, needsRegistration: true, listsProviders: true, reportsSignIn: false },
    [RouteConstants.SEGMENTS.FORGOT_PASSWORD]: { recipe: FrameworkPageRecipe.FORGOT_PASSWORD, titleKey: 'forgotPassword', needsAuth: true, needsRegistration: false, listsProviders: false, reportsSignIn: false },
    [RouteConstants.SEGMENTS.RESET_PASSWORD]: { recipe: FrameworkPageRecipe.RESET_PASSWORD, titleKey: 'resetPassword', needsAuth: false, needsRegistration: false, listsProviders: false, reportsSignIn: false },
    [RouteConstants.SEGMENTS.VERIFY_EMAIL]: { recipe: FrameworkPageRecipe.VERIFY_EMAIL, titleKey: 'verifyEmail', needsAuth: false, needsRegistration: false, listsProviders: false, reportsSignIn: false },
    [AppPathConstants.AUTH.VERIFY_EMAIL_CHANGE]: { recipe: FrameworkPageRecipe.VERIFY_EMAIL_CHANGE, titleKey: 'verifyEmailChange', needsAuth: false, needsRegistration: false, listsProviders: false, reportsSignIn: true },
    [AppPathConstants.AUTH.YOUR_DETAILS]: { recipe: FrameworkPageRecipe.YOUR_DETAILS, titleKey: 'yourDetails', needsAuth: true, needsRegistration: false, listsProviders: false, reportsSignIn: false },
    [AppPathConstants.FRONTEND.EMAIL_PREFERENCES]: { recipe: FrameworkPageRecipe.EMAIL_PREFERENCES, titleKey: 'emailPreferences', needsAuth: false, needsRegistration: false, listsProviders: false, reportsSignIn: false },
  };

  /** What people look for in a search engine ("<site> login"). The other pages are steps of a flow or are opened from an email. */
  private static readonly SEARCHED_FOR: string[] = [FrameworkPageRecipe.LOGIN, FrameworkPageRecipe.REGISTER];

  /** What `resolve` reads for the sign-in form, as the form takes it (`IAuthShellProps`). */
  private static readonly FORM_FACTS: string[] = ['ssoProviders', 'signInProvider', 'signUpPath', 'siteSignIn'];

  private static readonly ACCOUNT_ROUTE: IFrameworkSitePageRoute = { recipe: FrameworkPageRecipe.ACCOUNT, titleKey: 'account', needsAuth: false, needsRegistration: false, listsProviders: false, reportsSignIn: false };

  private static readonly FILE_SHARE_ROUTE: IFrameworkSitePageRoute = { recipe: FrameworkPageRecipe.FILE_SHARE, titleKey: 'fileShare', needsAuth: false, needsRegistration: false, listsProviders: false, reportsSignIn: false };

  /** `/your-email/<provider>`: the page names the provider the person came from in its first paint. */
  private static readonly YOUR_EMAIL_ROUTE: IFrameworkSitePageRoute = { recipe: FrameworkPageRecipe.YOUR_EMAIL, titleKey: 'yourEmail', needsAuth: true, needsRegistration: false, listsProviders: false, reportsSignIn: false };

  /**
   * The content slug a theme seeds to brand the page at `slug` (no leading slash): `files` for a share link,
   * `slug` itself for every other path.
   */
  static contentSlug(slug: string): string {
    return FrameworkSitePage.shareToken(slug) ? FileSharePageSlug.CONTENT_PAGE_SLUG : slug;
  }

  /**
   * An address whose last part is a credential (a share link, with or without a language before it). Its document
   * is never kept in a cache: one entry per token is of no use to anyone else, and the address must not be stored.
   */
  static isCredentialPath(pathname: string): boolean {
    const segments = String(pathname || '').split('/').filter(Boolean);
    return segments.length >= 2 && segments.length <= 3 && segments[segments.length - 2].toLowerCase() === FileSharePageSlug.PATH;
  }

  /**
   * The framework page for `slug` (no leading slash), or null when the path is not one or is switched off.
   * Its title comes from `copy`, the host's own language packs.
   */
  static async resolve(slug: string, locale: string, copy: IDocumentCopy): Promise<Record<string, unknown> | null> {
    const path = `/${String(slug || '').replace(/^\/+|\/+$/g, '')}`;
    const route = FrameworkSitePage.routeFor(path);
    if (!route) return null;
    if (route.needsAuth && !(await FrontendAuthUtils.isFrontendAuthEnabled())) return null;
    if (route.needsRegistration && !(await FrontendAuthUtils.isFrontendRegistrationEnabled())) return null;
    const signInProvider = route === FrameworkSitePage.YOUR_EMAIL_ROUTE ? await FrameworkSitePage.provider(path) : undefined;
    if (signInProvider === null) return null;
    return {
      slug: FrameworkSitePage.contentSlug(path.slice(1)),
      title: copy.t(locale, `frontend.frameworkPages.${route.titleKey}.title`),
      recipe: route.recipe,
      locale,
      ...(FrameworkSitePage.SEARCHED_FOR.includes(route.recipe) ? {} : { metaRobots: 'noindex,follow' }),
      ...(route.listsProviders ? await FrameworkSitePage.providers() : {}),
      ...(route.recipe === FrameworkPageRecipe.LOGIN ? { signUpPath: await FrontendAuthUtils.signUpPath() } : {}),
      ...(signInProvider ? { signInProvider } : {}),
      ...(route.reportsSignIn ? { siteSignIn: await FrontendAuthUtils.isFrontendAuthEnabled() } : {}),
    };
  }

  /**
   * The site's own page at a path the framework answers too (a `login` page made in the admin), with what the
   * sign-in form on it needs from the server: the form is the framework's whoever owns the page, and asked for in
   * the browser instead its provider buttons arrive seconds later and push it down.
   */
  static withFormFacts(doc: Record<string, unknown>, frameworkPage: Record<string, unknown> | null): Record<string, unknown> {
    const facts = FrameworkSitePage.FORM_FACTS.filter((key) => frameworkPage?.[key] !== undefined);
    return facts.length ? { ...doc, ...Object.fromEntries(facts.map((key) => [key, frameworkPage?.[key]])) } : doc;
  }

  /**
   * Where a visit to the framework's own sign-up goes on a site whose operator chose another page for it, or ''
   * when it stays: two forms that open an account differently would be two ways to end up in the wrong place.
   */
  static async signUpElsewhere(page: Record<string, unknown>): Promise<string> {
    if (page.recipe !== FrameworkPageRecipe.REGISTER) return '';
    const path = await FrontendAuthUtils.signUpPath();
    return path && path !== RouteConstants.SEGMENTS.REGISTER ? path : '';
  }

  private static routeFor(path: string): IFrameworkSitePageRoute | null {
    if (path === AccountRouteUtils.base() || AccountRouteUtils.parseSection(path)) return FrameworkSitePage.ACCOUNT_ROUTE;
    if (FrameworkSitePage.shareToken(path.slice(1))) return FrameworkSitePage.FILE_SHARE_ROUTE;
    if (path.startsWith(`${AppPathConstants.AUTH.YOUR_EMAIL}/`)) return FrameworkSitePage.YOUR_EMAIL_ROUTE;
    return FrameworkSitePage.ROUTES[path] ?? null;
  }

  /** The token of a share link `files/<token>`, or '' for any other slug. */
  private static shareToken(slug: string): string {
    const segments = String(slug || '').split('/').filter(Boolean);
    return segments.length === 2 && segments[0].toLowerCase() === FileSharePageSlug.PATH ? segments[1] : '';
  }

  /** The provider `/your-email/<provider>` names, or null when the site does not offer it. */
  private static async provider(path: string): Promise<unknown | null> {
    const key = path.slice(AppPathConstants.AUTH.YOUR_EMAIL.length + 1);
    const listed = (await FrameworkSitePage.providers()).ssoProviders as { providers?: Array<{ key?: string }> } | undefined;
    return listed?.providers?.find((provider) => provider.key === key) ?? null;
  }

  /**
   * The sign-in providers, listed with the page so their buttons are in the first paint. Asked for in the
   * browser instead, they arrived after the form and pushed it down under the visitor's pointer. No answer
   * leaves the key out, and the form asks for them itself as before.
   */
  private static async providers(): Promise<{ ssoProviders?: unknown }> {
    const listed = await ServerApi.serverFetchJson(SystemConstants.API_PATH.AUTH.SSO_PROVIDERS);
    return listed && typeof listed === 'object' ? { ssoProviders: listed } : {};
  }
}
