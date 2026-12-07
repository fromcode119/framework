import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthTranslations } from '@react/auth/auth-translations';
import { AuthLoginForm } from '@react/auth/auth-login-form';
import { AuthRegisterForm } from '@react/auth/auth-register-form';
import { AuthForgotForm } from '@react/auth/auth-forgot-form';

/**
 * The sign-in forms arrive as server markup before the page's script takes them over. A form with no
 * method submits with GET, so pressing Enter in that window put the email and the password in the
 * address bar, the browser history and the access logs. The forms now submit with POST, and their
 * button stays disabled until the script has the form, which also stops Enter.
 */
describe('auth forms before the page script takes over', () => {
  AuthTranslations.register();
  const t = (_key: string, _params?: unknown, fallback?: string) => fallback ?? '';
  const tree = (form: JSX.Element) => (
    <PluginRuntimeContext.context.Provider value={{ api: {}, translation: { t }, locale: 'en' } as any}>
      {form}
    </PluginRuntimeContext.context.Provider>
  );

  it.each([
    ['sign-in', <AuthLoginForm key="login" />],
    ['sign-up', <AuthRegisterForm key="register" />],
    ['forgotten password', <AuthForgotForm key="forgot" />],
  ])('the %s form submits with POST', (_name, form) => {
    const { container } = render(tree(form));
    expect(container.querySelector('form')?.getAttribute('method')).toBe('post');
  });

  it('keeps the submit button disabled in the server markup and enables it once the browser has the form', () => {
    expect(renderToString(tree(<AuthLoginForm />))).toMatch(/<button type="submit" disabled="" class="fc-auth__button"/);
    const { container } = render(tree(<AuthLoginForm />));
    expect(container.querySelector('button[type="submit"]')?.hasAttribute('disabled')).toBe(false);
  });
});
