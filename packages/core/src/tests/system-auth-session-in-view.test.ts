// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.example.com/"}
import { describe, expect, it, vi } from 'vitest';
import { CookieConstants } from '@core/constants/cookie.constants';
import { SystemAuthSession } from '@core/clients/system-auth-session';

/** Two windows side by side are both in view and never "shown" again: the page notices a sign-out by itself. */
describe('SystemAuthSession, a page that stays in view', () => {
  it('notices a sign-out made elsewhere within a few seconds', () => {
    vi.useFakeTimers();
    try {
      document.cookie = `${CookieConstants.CLIENT_SESSION_MARKER}=1; path=/; domain=.example.com`;
      new SystemAuthSession();
      let told = 0;
      window.addEventListener('authStateChanged', () => { told += 1; });
      vi.advanceTimersByTime(2_100);
      expect(told).toBe(0);
      document.cookie = `${CookieConstants.CLIENT_SESSION_MARKER}=; path=/; domain=.example.com; max-age=0`;
      vi.advanceTimersByTime(2_100);
      expect(told).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
