/**
 * Reads the browser and the operating system out of a raw User-Agent string, so a person is shown
 * "Chrome" and "macOS" instead of an opaque header. Each part is '' when nothing recognisable is found.
 * Browser and OS names are proper nouns, written the same in every language; how they are joined
 * ("Chrome on macOS", "Chrome · macOS") is the caller's copy.
 */
export class UserAgentDeviceUtils {
  static browser(userAgent: unknown): string {
    const ua = String(userAgent || '');
    if (/curl\//i.test(ua)) return 'curl';
    if (/^node|nodejs|node-fetch|axios|undici/i.test(ua)) return 'Node.js';
    if (/Electron|Claude/i.test(ua)) return 'Desktop app';
    if (/Edg\//i.test(ua)) return 'Edge';
    if (/OPR\/|Opera/i.test(ua)) return 'Opera';
    if (/Firefox\/|FxiOS\//i.test(ua)) return 'Firefox';
    if (/Chrome\/|CriOS\//i.test(ua)) return 'Chrome';
    if (/Safari\//i.test(ua)) return 'Safari';
    return '';
  }

  static os(userAgent: unknown): string {
    const ua = String(userAgent || '');
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    if (/Android/i.test(ua)) return 'Android';
    if (/CrOS/i.test(ua)) return 'ChromeOS';
    if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Linux/i.test(ua)) return 'Linux';
    return '';
  }
}
