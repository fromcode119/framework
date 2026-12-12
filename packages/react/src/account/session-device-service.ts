import { UserAgentDeviceUtils } from '@fromcode119/core/client';

/**
 * Derives a human-friendly "Browser · OS" label from a raw User-Agent string for the account Sessions
 * panel, so a buyer sees "Chrome · macOS" instead of an opaque UA. Returns '' when nothing recognisable
 * is found (the panel then falls back to its "unknown device" copy).
 */
export class AccountSessionDeviceService {
  static label(userAgent: string): string {
    const ua = String(userAgent || '').trim();
    if (!ua) return '';
    const parts = [UserAgentDeviceUtils.browser(ua), UserAgentDeviceUtils.os(ua)].filter(Boolean);
    if (parts.length) return parts.join(' · ');
    // Non-browser clients (API scripts, server tooling) have no OS token — show the raw token.
    return ua.length > 40 ? `${ua.slice(0, 40)}…` : ua;
  }
}
