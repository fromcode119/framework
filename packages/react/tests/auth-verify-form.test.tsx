import { RuntimeBootHintConstants } from '@fromcode119/core/client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthTranslations } from '@react/auth/auth-translations';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { AuthShell } from '@react/auth/auth-shell';
import { AuthWords } from '@react/auth/auth-words';
import '@react/auth/auth-shell-implementation';
import { AuthVerifyForm } from '@react/auth/auth-verify-form';
// Every language but English lives in the locale packs, which the server render and a document's runtime register.
import '@fromcode119/react/i18n/framework-locale-packs';

/**
 * The confirmation page used to show a raw token field, and kept offering "Did not get the email?"
 * after the email was already confirmed. The link now confirms on arrival; a confirmed visitor sees
 * the confirmation and the sign-in button only, and a refused link explains itself in the page language.
 */
describe('AuthVerifyForm', () => {
  AuthTranslations.register();
  const t = (_key: string, _params?: unknown, fallback?: string) => fallback ?? '';

  afterEach(() => window.history.replaceState({}, '', '/'));

  const mount = (api: unknown) => render(
    <PluginRuntimeContext.context.Provider value={{ api, translation: { t }, locale: 'bg' } as any}>
      <AuthVerifyForm documentLocale="bg" />
    </PluginRuntimeContext.context.Provider>,
  );

  it('confirms the emailed link on arrival and then offers only sign-in', async () => {
    window.history.replaceState({}, '', '/verify-email?token=tok-ok');
    const api = { post: vi.fn(async () => ({ success: true })) };
    mount(api);
    await screen.findByText('Имейлът ви е потвърден');
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0][1]).toEqual({ token: 'tok-ok' });
    expect(screen.getByRole('link', { name: 'Вход' }).getAttribute('href')).toBe('/login');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByText('Изпрати нова връзка')).toBeNull();
  });

  it('asks the page to start at once while the link is being confirmed, and no longer', async () => {
    window.history.replaceState({}, '', '/verify-email?token=tok-now');
    let answer: (value: unknown) => void = () => undefined;
    const { container } = mount({ post: vi.fn(() => new Promise((resolve) => { answer = resolve; })) });
    const waiting = () => container.querySelector(`[${RuntimeBootHintConstants.ATTRIBUTE}]`);
    expect(waiting()).not.toBeNull();
    answer({ success: true });
    await screen.findByText('Имейлът ви е потвърден');
    expect(waiting()).toBeNull();
  });

  it('sends a person whose sign-up made a workspace to ONE sign-in here, not to a second one there', async () => {
    window.history.replaceState({}, '', '/verify-email?token=tok-ws');
    mount({ post: vi.fn(async () => ({ success: true, workspace: { url: 'https://mine.example.test/' } })) });
    const link = await screen.findByRole('link', { name: 'Влез и отвори пространството си' });
    expect(link.getAttribute('href')).toBe('/login');
  });

  it('explains a refused link in the page language and offers a new one', async () => {
    window.history.replaceState({}, '', '/verify-email?token=tok-old');
    const refused = Object.assign(new Error('Verification link has expired. Please request a new one.'), {
      statusCode: 400, data: { error: 'Verification link has expired. Please request a new one.', code: 'tokenExpired' },
    });
    mount({ post: vi.fn(async () => { throw refused; }) });
    await screen.findByText('Тази връзка вече не работи');
    expect(screen.queryByText(/Verification link has expired/)).toBeNull();
    expect(screen.getByText('Изпрати нова връзка')).toBeTruthy();
  });

  it('without a token asks the visitor to open the link and offers a new one', async () => {
    window.history.replaceState({}, '', '/verify-email');
    const api = { post: vi.fn() };
    mount(api);
    await screen.findByText('Проверете пощата си');
    await waitFor(() => expect(screen.getByText('Изпрати нова връзка')).toBeTruthy());
    expect(api.post).not.toHaveBeenCalled();
  });

  it('names the address a new link went to, and lets it be sent again or changed', async () => {
    window.history.replaceState({}, '', '/verify-email');
    const post = vi.fn(async () => ({ success: true }));
    const view = mount({ post });
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'dan@example.com' } });
    fireEvent.submit(view.container.querySelector('form') as HTMLFormElement);
    expect((await screen.findByText('dan@example.com')).tagName).toBe('B');
    fireEvent.click(screen.getByText('изпратете го пак'));
    await screen.findByText('Изпратено отново.');
    expect(post).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText('Смяна на адреса'));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('dan@example.com');
  });

  it('reads the words a site gave for its sign-in pages before the framework\'s own', async () => {
    window.history.replaceState({}, '', '/verify-email');
    render(
      <PluginRuntimeContext.context.Provider value={{ api: { post: vi.fn() }, translation: { t }, locale: 'bg' } as any}>
        <AuthWords words={{ 'auth.verify.missingTitle': 'Виж си пощата', 'auth.verify.resendSubmit': '' }}><AuthShell mode={AuthMode.VERIFY} documentLocale="bg" /></AuthWords>
      </PluginRuntimeContext.context.Provider>,
    );
    await screen.findByText('Виж си пощата');
    expect(screen.getByText('Изпрати нова връзка')).toBeTruthy();
  });
});
