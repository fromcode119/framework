import { FrameworkSitePage, FrontendAuthUtils, FrontendPublicSettings, ServerApi } from '@fromcode119/document-plan';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameworkPageRecipe } from '@fromcode119/core/client';
import { ServerApiUtils } from '@/lib/server-api/server-api';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';
// The server registers every language of the storefront copy; English alone is built in.
import '@/lib/i18n/frontend-copy-locales';

/**
 * A site whose theme seeds no sign-in or account page still has them: the storefront gives the path a
 * page with the framework's recipe, rendered inside the theme's layout. A theme with no `login` page
 * used to leave its customers with no way to sign in at all.
 */
describe('FrameworkSitePage', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  const listed = { providers: [{ key: 'google', label: 'Google' }] };

  function settings(auth: boolean, registration: boolean, providers: unknown = listed, signUpPage = ''): void {
    vi.spyOn(FrontendAuthUtils, 'isFrontendAuthEnabled').mockResolvedValue(auth);
    vi.spyOn(FrontendAuthUtils, 'isFrontendRegistrationEnabled').mockResolvedValue(registration);
    vi.spyOn(FrontendPublicSettings, 'readSettingValue').mockResolvedValue(signUpPage);
    vi.spyOn(ServerApi, 'serverFetchJson').mockResolvedValue(providers);
  }

  it('gives every sign-in path and the account its recipe, titled in the page language', async () => {
    settings(true, true);
    const expected: Record<string, [string, string]> = {
      login: [FrameworkPageRecipe.LOGIN, 'Вход'],
      register: [FrameworkPageRecipe.REGISTER, 'Регистрация'],
      'forgot-password': [FrameworkPageRecipe.FORGOT_PASSWORD, 'Забравена парола'],
      'reset-password': [FrameworkPageRecipe.RESET_PASSWORD, 'Нова парола'],
      'verify-email': [FrameworkPageRecipe.VERIFY_EMAIL, 'Потвърждаване на имейла'],
      account: [FrameworkPageRecipe.ACCOUNT, 'Моят профил'],
      'account/orders': [FrameworkPageRecipe.ACCOUNT, 'Моят профил'],
      unsubscribe: [FrameworkPageRecipe.EMAIL_PREFERENCES, 'Настройки за имейли'],
    };
    for (const [slug, [recipe, title]] of Object.entries(expected)) {
      const providers = slug === 'login' || slug === 'register' ? { ssoProviders: listed } : {};
      const signUp = slug === 'login' ? { signUpPath: '/register' } : {};
      expect(await FrameworkSitePage.resolve(slug, 'bg', FrontendCopy), slug).toEqual({ slug, title, recipe, locale: 'bg', ...(['login', 'register'].includes(slug) ? {} : { metaRobots: 'noindex,follow' }), ...providers, ...signUp });
    }
  });

  it('gives the pages a link from an email opens their recipe, whatever the sign-in switches say', async () => {
    settings(false, false);
    expect(await FrameworkSitePage.resolve('verify-email-change', 'en', FrontendCopy))
      .toEqual({ slug: 'verify-email-change', title: 'Confirm email change', recipe: FrameworkPageRecipe.VERIFY_EMAIL_CHANGE, locale: 'en', metaRobots: 'noindex,follow', siteSignIn: false });
    expect(await FrameworkSitePage.resolve('unsubscribe', 'en', FrontendCopy)).toMatchObject({ recipe: FrameworkPageRecipe.EMAIL_PREFERENCES });
    // A share link is the page `files` whatever its token: the token never reaches the document.
    expect(await FrameworkSitePage.resolve('files/abc123', 'en', FrontendCopy))
      .toEqual({ slug: 'files', title: 'Shared files', recipe: FrameworkPageRecipe.FILE_SHARE, locale: 'en', metaRobots: 'noindex,follow' });
    vi.restoreAllMocks();
    settings(true, false);
    expect(await FrameworkSitePage.resolve('verify-email-change', 'en', FrontendCopy)).toMatchObject({ siteSignIn: true });
  });

  it('knows a share link by its address, so no cache keeps one', () => {
    expect(FrameworkSitePage.contentSlug('files/abc123')).toBe('files');
    expect(FrameworkSitePage.contentSlug('files')).toBe('files');
    expect(FrameworkSitePage.contentSlug('about/team')).toBe('about/team');
    for (const path of ['/files/abc', '/bg/files/abc']) expect(FrameworkSitePage.isCredentialPath(path), path).toBe(true);
    for (const path of ['/files', '/about', '/files/a/b', '/']) expect(FrameworkSitePage.isCredentialPath(path), path).toBe(false);
  });

  it('lists the sign-in providers only with the pages that show their buttons', async () => {
    settings(true, true);
    await FrameworkSitePage.resolve('forgot-password', 'en', FrontendCopy);
    await FrameworkSitePage.resolve('account', 'en', FrontendCopy);
    expect(ServerApiUtils.serverFetchJson).not.toHaveBeenCalled();
    await FrameworkSitePage.resolve('login', 'en', FrontendCopy);
    expect(ServerApiUtils.serverFetchJson).toHaveBeenCalledWith('/auth/sso/providers');
  });

  it('leaves the providers out when the api gave no answer, so the form asks for them itself', async () => {
    settings(true, true, null);
    expect(await FrameworkSitePage.resolve('login', 'en', FrontendCopy)).not.toHaveProperty('ssoProviders');
  });

  it('gives the site\'s own sign-in page what the form on it needs, and leaves every other page as it is', async () => {
    settings(true, true);
    const own = { id: 7, slug: 'login', title: 'Welcome back' };
    expect(FrameworkSitePage.withFormFacts(own, await FrameworkSitePage.resolve('login', 'en', FrontendCopy)))
      .toEqual({ ...own, ssoProviders: listed, signUpPath: '/register' });
    expect(FrameworkSitePage.withFormFacts(own, await FrameworkSitePage.resolve('account', 'en', FrontendCopy))).toBe(own);
    expect(FrameworkSitePage.withFormFacts(own, null)).toBe(own);
  });

  it('leads the framework\'s own sign-up to the page the operator chose for it', async () => {
    settings(true, true, listed, '/start');
    expect(await FrameworkSitePage.signUpElsewhere({ recipe: FrameworkPageRecipe.REGISTER })).toBe('/start');
    expect(await FrameworkSitePage.signUpElsewhere({ recipe: FrameworkPageRecipe.LOGIN })).toBe('');
    vi.restoreAllMocks();
    settings(true, true);
    expect(await FrameworkSitePage.signUpElsewhere({ recipe: FrameworkPageRecipe.REGISTER })).toBe('');
  });

  it('sends people without an account to the page the site names, and nowhere when it takes no registrations', async () => {
    settings(true, true, listed, '/start');
    expect(await FrameworkSitePage.resolve('login', 'en', FrontendCopy)).toMatchObject({ signUpPath: '/start' });
    vi.restoreAllMocks();
    settings(true, true, listed, '//elsewhere.example');
    expect(await FrameworkSitePage.resolve('login', 'en', FrontendCopy)).toMatchObject({ signUpPath: '/register' });
    vi.restoreAllMocks();
    settings(true, false, listed, '/start');
    expect(await FrameworkSitePage.resolve('login', 'en', FrontendCopy)).toMatchObject({ signUpPath: '' });
  });

  it('is not a page for any other path', async () => {
    settings(true, true);
    for (const slug of ['about', 'login/extra', 'accounts', 'files', 'files/a/b', 'unsubscribe/x']) {
      expect(await FrameworkSitePage.resolve(slug, 'en', FrontendCopy), slug).toBeNull();
    }
  });

  it('honours the storefront sign-in and registration switches; emailed links always work', async () => {
    settings(false, false);
    for (const slug of ['login', 'register', 'forgot-password']) expect(await FrameworkSitePage.resolve(slug, 'en', FrontendCopy), slug).toBeNull();
    for (const slug of ['reset-password', 'verify-email', 'account']) expect(await FrameworkSitePage.resolve(slug, 'en', FrontendCopy), slug).not.toBeNull();

    vi.restoreAllMocks();
    settings(true, false);
    expect(await FrameworkSitePage.resolve('register', 'en', FrontendCopy)).toBeNull();
    expect(await FrameworkSitePage.resolve('login', 'en', FrontendCopy)).not.toBeNull();
  });
});
