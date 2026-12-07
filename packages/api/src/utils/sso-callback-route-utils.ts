import { SystemConstants } from '@fromcode119/core';
import { SsoOauthProvider } from '@api/controllers/auth/sso/enums/sso-oauth-provider.enum';

/**
 * Whether a request is a provider's form POST back to the redirect sign-in callback (Apple's answer).
 *
 * It comes from the provider's page, so it can never carry this site's CSRF header. It needs none: the
 * callback accepts only the state this browser started, sealed in a signed grant, which is the login-CSRF
 * protection of OAuth itself. Only providers that answer by POST are let through, so every other POST
 * to an auth path still meets the CSRF check.
 */
export class SsoCallbackRouteUtils {
  private static readonly PATTERN = new RegExp(
    `${SsoCallbackRouteUtils.escape(SystemConstants.API_PATH.AUTH.SSO_CALLBACK).replace(':provider', '([^/]+)')}/?$`,
  );

  static isPostedCallback(method: string, pathname: string): boolean {
    if (String(method).toUpperCase() !== 'POST') return false;
    const match = SsoCallbackRouteUtils.PATTERN.exec(String(pathname || ''));
    return Boolean(match && SsoOauthProvider.resolve(match[1])?.returnsByPost);
  }

  private static escape(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
