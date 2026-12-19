import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthTranslations } from '@react/auth/auth-translations';
import { AuthEmailChangeForm } from '@react/auth/auth-email-change-form';
// Every language but English lives in the locale packs, which the server render and a document's runtime register.
import '@fromcode119/react/i18n/framework-locale-packs';

/**
 * The link sent to a new address confirms it on arrival, once per page load: a second post of the same token is
 * answered "already used", which painted a refusal over a change that worked. A refused link can be tried again.
 */
describe('AuthEmailChangeForm', () => {
  AuthTranslations.register();
  const t = (_key: string, _params?: unknown, fallback?: string) => fallback ?? '';

  afterEach(() => window.history.replaceState({}, '', '/'));

  const mount = (api: unknown, siteSignIn = true) => render(
    <PluginRuntimeContext.context.Provider value={{ api, translation: { t }, locale: 'bg' } as any}>
      <AuthEmailChangeForm documentLocale="bg" siteSignIn={siteSignIn} />
    </PluginRuntimeContext.context.Provider>,
  );

  it('confirms the token from the link on arrival, once, and offers sign-in', async () => {
    window.history.replaceState({}, '', '/verify-email-change?token=tok-ok');
    const api = { post: vi.fn(async () => ({ success: true })) };
    mount(api);
    mount(api);
    await screen.findAllByText('Имейлът ви е сменен');
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0][1]).toEqual({ token: 'tok-ok' });
    expect(screen.getAllByRole('link', { name: 'Вход' })[0].getAttribute('href')).toBe('/login');
  });

  it('explains a refused link in the page language and lets the visitor try again', async () => {
    window.history.replaceState({}, '', '/verify-email-change?token=tok-old');
    const refused = Object.assign(new Error('Invalid token'), { statusCode: 400, data: { error: 'Invalid token' } });
    const api = { post: vi.fn(async () => { throw refused; }) };
    mount(api, false);
    await screen.findByText('Новият имейл не беше потвърден. Връзката може да е изтекла.');
    expect(screen.queryByText('Проблем с паролата?')).toBeNull();
    api.post.mockResolvedValueOnce({ success: true } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Потвърди новия имейл' }));
    await screen.findByText('Имейлът ви е сменен');
    expect(api.post).toHaveBeenCalledTimes(2);
  });
});
