import { LocalPathUtils, RouteConstants } from '@fromcode119/core/client';
import { FrontendPublicSettings } from './frontend-public-settings';

export class FrontendAuthUtils {
  static async isFrontendAuthEnabled(): Promise<boolean> {
    const raw = await FrontendAuthUtils.readSettingValue('frontend_auth_enabled');
    return FrontendAuthUtils.parseBoolean(raw, true);
  }

  static async isFrontendRegistrationEnabled(): Promise<boolean> {
    const raw = await FrontendAuthUtils.readSettingValue('frontend_registration_enabled');
    return FrontendAuthUtils.parseBoolean(raw, true);
  }

  /** The page where this site's visitors sign up: the operator's own, else `/register`. Blank when registration is off. */
  static async signUpPath(): Promise<string> {
    if (!(await FrontendAuthUtils.isFrontendRegistrationEnabled())) return '';
    return LocalPathUtils.safe(await FrontendAuthUtils.readSettingValue('signup_page_path')) || RouteConstants.SEGMENTS.REGISTER;
  }

  // ---------------------------------------------------------------------------
  // Private static helpers (implementation details — not part of public API)
  // ---------------------------------------------------------------------------

  private static parseBoolean(value: any, fallback: boolean): boolean {
    if (value === undefined || value === null || value === '') return fallback;
    const normalized = String(value).trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
    if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    return fallback;
  }

  private static async readSettingValue(key: string): Promise<string> {
    return FrontendPublicSettings.readSettingValue(key);
  }
}