import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthTranslations } from '@react/auth/auth-translations';
import { AuthDetailsForm } from '@react/auth/auth-details-form';
import { SystemConstants } from '@fromcode119/core/client';

/** The page after a provider sign-in writes only what was given, refuses what is not a number or a date, and is skipped only where nothing is required. */
describe('AuthDetailsForm', () => {
  AuthTranslations.register();
  const t = (_key: string, _params?: unknown, fallback?: string) => fallback ?? '';
  afterEach(() => window.history.replaceState({}, '', '/'));

  const mount = async (settings: Record<string, string>, person: Record<string, string> = {}) => {
    const api = { get: vi.fn(async () => ({ person })), patch: vi.fn(async () => { throw Object.assign(new Error('x'), { statusCode: 500 }); }) };
    const globalSettings = { [SystemConstants.PUBLIC_SETTINGS_NAMESPACE]: settings };
    render(
      <PluginRuntimeContext.context.Provider value={{ api, translation: { t }, locale: 'en', globalSettings } as any}>
        <AuthDetailsForm documentLocale="en" />
      </PluginRuntimeContext.context.Provider>,
    );
    await waitFor(() => expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false));
    return api;
  };

  const OPTIONAL = { signup_phone_field: 'optional', signup_birth_date_field: 'optional' };

  it('saves the phone and the birth date on the person', async () => {
    const api = await mount(OPTIONAL);
    fireEvent.change(screen.getByLabelText('Phone (optional)'), { target: { value: '+359 88 123 4567' } });
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '1980' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    expect((api.patch.mock.calls as any)[0][1]).toEqual({ phone: '+359 88 123 4567', birthDate: '1980-04-12' });
    await screen.findByText('Your details could not be saved. Please try again.');
  });

  it('refuses a phone that is not one, without sending it', async () => {
    const api = await mount(OPTIONAL);
    fireEvent.change(screen.getByLabelText('Phone (optional)'), { target: { value: 'call me' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Please enter a valid phone number.');
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('starts from the date the record has, and offers no way past a required field', async () => {
    await mount({ signup_phone_field: 'required', signup_birth_date_field: 'optional' }, { birthDate: '1980-04-12T00:00:00.000Z' });
    expect((screen.getByLabelText('Year') as HTMLInputElement).value).toBe('1980');
    expect(screen.queryByText('Skip')).toBeNull();
  });
});
