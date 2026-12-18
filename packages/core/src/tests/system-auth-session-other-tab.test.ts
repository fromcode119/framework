// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.example.com/"}
import { describe, expect, it } from 'vitest';
import { CookieConstants } from '@core/constants/cookie.constants';
import { SystemAuthSession } from '@core/clients/system-auth-session';

/**
 * Signing out on another host of the site (the console) removed the domain-wide marker, but a tab already
 * open on the site kept its "signed in" header until a reload: nothing told it.
 */
describe('SystemAuthSession, signed out elsewhere', () => {
  it('tells the page once it is looked at again, and only when the sign-in changed', () => {
    document.cookie = `${CookieConstants.CLIENT_SESSION_MARKER}=1; path=/; domain=.example.com`;
    new SystemAuthSession();
    let told = 0;
    window.addEventListener('authStateChanged', () => { told += 1; });

    window.dispatchEvent(new Event('focus'));
    expect(told).toBe(0);

    // Another host of the site ends the session: the marker for the whole domain goes.
    document.cookie = `${CookieConstants.CLIENT_SESSION_MARKER}=; path=/; domain=.example.com; max-age=0`;
    window.dispatchEvent(new Event('focus'));
    expect(told).toBe(1);
    expect(new SystemAuthSession().hasStoredSession()).toBe(false);

    window.dispatchEvent(new Event('focus'));
    expect(told).toBe(1);
  });

});
