import { FrameworkEmailSender, SystemConstants, SystemSettingRegistry } from '@fromcode119/core';

/**
 * The settings save's refusals for a value a setting cannot use. Each is answered with the key and
 * what it accepts, and nothing is stored: a value kept but unusable is a control that appears to work.
 */
export class SettingValueRefusals {
  /** The 400 body for the first unusable value in `payload`, or null when every value can be stored. */
  static of(payload: Record<string, unknown>): { error: string; message: string; key?: string; keys?: string[] } | null {
    return SettingValueRefusals.outOfRange(payload) ?? SettingValueRefusals.badSender(payload);
  }

  /** A number outside the setting's declared range; empty means "the default" and always passes. */
  private static outOfRange(payload: Record<string, unknown>) {
    const outOfRange = SystemSettingRegistry.rangeViolations(payload);
    if (outOfRange.length === 0) return null;
    return {
      error: 'setting_out_of_range',
      message: outOfRange.map((v) => `${v.key} must be ${v.max !== undefined ? `between ${v.min} and ${v.max}` : `at least ${v.min}`} (got ${String(v.value)}); leave it empty for the default.`).join(' '),
      keys: outOfRange.map((v) => v.key),
    };
  }

  /** A platform-server From with no address in it would be refused by the mail server on every message. */
  private static badSender(payload: Record<string, unknown>) {
    const key = SystemConstants.META_KEY.EMAIL_PLATFORM_FROM;
    const value = payload[key];
    if (value === undefined || value === null || String(value).trim() === '' || FrameworkEmailSender.parse(value)) return null;
    return {
      error: 'invalid_email_sender',
      message: `"${String(value)}" is not an email address. Write it as Example Shop <hello@example.com> or hello@example.com, or leave it empty to send as the platform.`,
      key,
    };
  }
}
