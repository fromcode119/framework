import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { AuthLoginForm } from '@react/auth/auth-login-form';

/**
 * A site may sign people up on a page of its own. The link used to open the framework's form always, even
 * on a site that takes no registrations, where that address answers "not found".
 */
describe('AuthLoginForm sign-up link', () => {
  const t = (_key: string, _params?: unknown, fallback?: string) => fallback ?? '';

  const mount = (signUpPath: string | undefined, onSwitchMode: (mode: AuthMode) => void) => render(
    <PluginRuntimeContext.context.Provider value={{ api: {}, translation: { t }, locale: 'en' } as any}>
      <AuthLoginForm signUpPath={signUpPath} onSwitchMode={onSwitchMode} />
    </PluginRuntimeContext.context.Provider>,
  );

  it("opens the site's own page as a page, not the framework's form", () => {
    const onSwitchMode = vi.fn();
    mount('/start', onSwitchMode);
    const link = screen.getByRole('link', { name: 'Create one' });
    expect(link.getAttribute('href')).toBe('/start');
    fireEvent.click(link);
    expect(onSwitchMode).not.toHaveBeenCalled();
  });

  it("switches to the framework's form when the site names no page", () => {
    const onSwitchMode = vi.fn();
    mount(undefined, onSwitchMode);
    fireEvent.click(screen.getByRole('link', { name: 'Create one' }));
    expect(onSwitchMode).toHaveBeenCalledWith(AuthMode.REGISTER);
  });

  it('offers nothing when the site takes no registrations', () => {
    mount('', vi.fn());
    expect(screen.queryByRole('link', { name: 'Create one' })).toBeNull();
  });
});
