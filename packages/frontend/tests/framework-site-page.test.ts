import { FrameworkSitePage, FrontendAuthUtils, ServerApi } from '@fromcode119/document-plan';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameworkPageRecipe } from '@fromcode119/core/client';
import { ServerApiUtils } from '@/lib/server-api/server-api';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';

/**
 * A site whose theme seeds no sign-in or account page still has them: the storefront gives the path a
 * page with the framework's recipe, rendered inside the theme's layout. A theme with no `login` page
 * used to leave its customers with no way to sign in at all.
 */
describe('FrameworkSitePage', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  const listed = { providers: [{ key: 'google', label: 'Google' }] };

  function settings(auth: boolean, registration: boolean, providers: unknown = listed): void {
    vi.spyOn(FrontendAuthUtils, 'isFrontendAuthEnabled').mockResolvedValue(auth);
    vi.spyOn(FrontendAuthUtils, 'isFrontendRegistrationEnabled').mockResolvedValue(registration);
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
    };
    for (const [slug, [recipe, title]] of Object.entries(expected)) {
      const providers = slug === 'login' || slug === 'register' ? { ssoProviders: listed } : {};
      expect(await FrameworkSitePage.resolve(slug, 'bg', FrontendCopy), slug).toEqual({ slug, title, recipe, locale: 'bg', ...providers });
    }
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

  it('is not a page for any other path', async () => {
    settings(true, true);
    for (const slug of ['about', 'login/extra', 'accounts', 'verify-email-change']) {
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
