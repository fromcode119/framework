// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.example.com/login"}
import { describe, expect, it } from 'vitest';
import { CookieConstants } from '@core/constants/cookie.constants';
import { SystemAuthSession } from '@core/clients/system-auth-session';

/**
 * The server writes the "there is a session" marker for the whole domain. Clearing only the page host's
 * copy left it behind after the session had ended, so the site kept offering a signed-in button that led
 * to the account page and straight back to sign-in.
 */
describe('SystemAuthSession.clearSession', () => {
  it('removes a marker written for the parent domain', () => {
    document.cookie = `${CookieConstants.CLIENT_SESSION_MARKER}=1; path=/; domain=.example.com`;
    const session = new SystemAuthSession();
    expect(session.hasStoredSession()).toBe(true);

    session.clearSession();

    expect(session.hasStoredSession()).toBe(false);
  });
});
