import { render } from '@testing-library/react';
import { SystemConstants } from '@fromcode119/core/client';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthTranslations } from '@react/auth/auth-translations';
import { AuthRegisterForm } from '@react/auth/auth-register-form';

/**
 * The API asks for the name of what a sign-up creates whenever the site's offer has a preset, with or
 * without a domain. The form used to ask only when BOTH were set, so a site whose offer had no domain
 * refused every sign-up from its own form.
 */
describe('AuthRegisterForm — the name of what sign-up creates', () => {
  AuthTranslations.register();
  const t = (_key: string, _params?: unknown, fallback?: string) => fallback ?? '';

  const form = (offer: Record<string, string>) => render(
    <PluginRuntimeContext.context.Provider value={{ api: {}, translation: { t }, locale: 'en', globalSettings: { [SystemConstants.PUBLIC_SETTINGS_NAMESPACE]: offer } } as any}>
      <AuthRegisterForm documentLocale="en" />
    </PluginRuntimeContext.context.Provider>,
  );
  const nameField = (view: ReturnType<typeof form>) => view.container.querySelector('input[name="workspaceName"]');

  it('is asked when the offer has a preset and no domain', () => {
    expect(nameField(form({ [SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET]: 'acme' }))).not.toBeNull();
  });

  it('is asked when the offer has a preset and a domain', () => {
    expect(nameField(form({ [SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET]: 'acme', [SystemConstants.META_KEY.SIGNUP_WORKSPACE_DOMAIN]: 'example.com' }))).not.toBeNull();
  });

  it('is not asked when the site offers nothing', () => {
    expect(nameField(form({}))).toBeNull();
  });
});
