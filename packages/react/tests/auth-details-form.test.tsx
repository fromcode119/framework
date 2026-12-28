import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthTranslations } from '@react/auth/auth-translations';
import { AuthDetailsForm } from '@react/auth/auth-details-form';
import { SystemConstants } from '@fromcode119/core/client';

/** The page after a provider sign-in writes only what was given, refuses what is not a number or a date, and is skipped only where nothing is required. */
describe('AuthDetailsForm', () => {
  AuthTranslations.register();
  Element.prototype.scrollIntoView = vi.fn();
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
    fireEvent.change(screen.getByLabelText('Phone optional'), { target: { value: '+359 88 123 4567' } });
    fireEvent.change(screen.getByLabelText('Birth date optional'), { target: { value: '04/12/1980' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    expect((api.patch.mock.calls as any)[0][1]).toEqual({ phone: '+359881234567', birthDate: '1980-04-12' });
    await screen.findByText('Your details could not be saved. Please try again.');
  });

  it('refuses a phone that is not one, without sending it', async () => {
    const api = await mount(OPTIONAL);
    fireEvent.change(screen.getByLabelText('Phone optional'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Please enter a valid phone number.');
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('starts from the date the record has, and offers no way past a required field', async () => {
    await mount({ signup_phone_field: 'required', signup_birth_date_field: 'optional' }, { birthDate: '1980-04-12T00:00:00.000Z' });
    expect((screen.getByLabelText('Birth date optional') as HTMLInputElement).value).toBe('04/12/1980');
    expect(screen.queryByText('Skip')).toBeNull();
  });

  it('reads the number with the site\'s own country, or with the one it is pasted with', async () => {
    const api = await mount({ ...OPTIONAL, country: 'BG' });
    const phone = screen.getByLabelText('Phone optional') as HTMLInputElement;
    fireEvent.change(phone, { target: { value: '088 123 4567' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect((api.patch.mock.calls as any)[0][1]).toEqual({ phone: '+359881234567' }));
    fireEvent.change(phone, { target: { value: '+49 1512 3456789' } });
    fireEvent.blur(phone);
    expect(phone.value).toBe('1512 3456789');
    screen.getByRole('button', { name: 'Country code: Germany +49' });
  });

  it('picks a birth date by year, month and day', async () => {
    await mount(OPTIONAL);
    fireEvent.click(screen.getByRole('button', { name: 'Open the calendar' }));
    for (const name of ['1980', 'April', 'April 12, 1980']) fireEvent.click(screen.getByRole('button', { name }));
    expect((screen.getByLabelText('Birth date optional') as HTMLInputElement).value).toBe('04/12/1980');
  });
});
