import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthTranslations } from '@react/auth/auth-translations';
import { AuthLoginForm } from '@react/auth/auth-login-form';
import { AuthRegisterForm } from '@react/auth/auth-register-form';
import { AuthSocialSignIn } from '@react/auth/auth-social-sign-in';
import { AuthShellImplementation } from '@react/auth/auth-shell-implementation';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { LayoutPageContext } from '@react/theme-runtime/layout-page-context';
import { PageStyleProvider } from '@react/page-style-provider';

/**
 * The provider buttons ("Continue with Google") were asked for in the browser after the form had painted,
 * so they arrived a moment later above it and pushed the form down — a click aimed at a button landed on
 * whatever moved under it. A page that lists the providers with itself paints them at once.
 */
describe('social sign-in buttons in the first paint', () => {
  AuthTranslations.register();
  const t = (_key: string, _params?: unknown, fallback?: string) => fallback ?? '';
  const tree = (form: JSX.Element) => (
    <PluginRuntimeContext.context.Provider value={{ api: {}, translation: { t }, locale: 'en' } as any}>
      {form}
    </PluginRuntimeContext.context.Provider>
  );
  const listed = { providers: [{ key: 'google', label: 'Google' }, { key: 'apple', label: 'Apple' }] };

  afterEach(() => { vi.restoreAllMocks(); });

  it.each([
    ['sign-in', <AuthLoginForm key="login" ssoProviders={listed} />],
    ['sign-up', <AuthRegisterForm key="register" ssoProviders={listed} />],
  ])('the %s form paints the listed providers in its server markup', (_name, form) => {
    const html = renderToString(tree(form));
    expect(html).toContain('fc-auth__social-button--google');
    expect(html).toContain('fc-auth__social-button--apple');
  });

  it('a sign-in shell a theme layout places by URL reads the providers from the page it is drawing', () => {
    const html = renderToString(tree(
      <LayoutPageContext.context.Provider value={{ slug: 'login', ssoProviders: listed }}>
        <AuthShellImplementation mode={AuthMode.LOGIN} />
      </LayoutPageContext.context.Provider>,
    ));
    expect(html).toContain('fc-auth__social-button--google');
  });

  it('reads them through the page wrapper of a theme that has a layout shell of its own', () => {
    const html = renderToString(tree(
      <PageStyleProvider page={{ slug: 'login', ssoProviders: listed } as any} themeStyleVariants={undefined}>
        <AuthShellImplementation mode={AuthMode.LOGIN} />
      </PageStyleProvider>,
    ));
    expect(html).toContain('fc-auth__social-button--google');
  });

  it('does not ask again for providers the page already listed', () => {
    const load = vi.spyOn(AuthSocialSignIn.prototype as any, 'loadProviders');
    const { container } = render(tree(<AuthLoginForm ssoProviders={listed} />));
    expect(load).not.toHaveBeenCalled();
    expect(container.querySelectorAll('.fc-auth__social-button')).toHaveLength(2);
  });

  it('an empty list paints nothing and asks nothing', () => {
    const load = vi.spyOn(AuthSocialSignIn.prototype as any, 'loadProviders');
    const { container } = render(tree(<AuthLoginForm ssoProviders={{ providers: [] }} />));
    expect(load).not.toHaveBeenCalled();
    expect(container.querySelector('.fc-auth__social')).toBeNull();
  });

  it('a form given no list still asks for the providers after mounting', () => {
    const load = vi.spyOn(AuthSocialSignIn.prototype as any, 'loadProviders').mockResolvedValue(undefined);
    render(tree(<AuthLoginForm />));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('buttons placed on their own page return to the path that page gives, and never to another site', () => {
    const href = (next: string) => {
      const { container } = render(tree(<AuthSocialSignIn listed={listed} next={next} />));
      return new URL(container.querySelector('a')!.getAttribute('href')!, 'https://site.test').searchParams.get('returnTo');
    };
    expect(href('/subscribe?claim=abc')).toBe('/subscribe?claim=abc');
    expect(href('https://elsewhere.test/')).not.toContain('elsewhere');
  });
});
