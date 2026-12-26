import { ReactNode } from 'react';
import { Platform } from '@fromcode119/react-class-components';
import { ApiPathUtils, LocalPathUtils, RuntimeBridge, SystemApiPaths, SitePathUtils } from '@fromcode119/core/client';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthSocialProvider } from '@react/auth/auth-social-provider';
import { IAuthSocialSignInState } from '@react/auth/interfaces/auth-social-sign-in-state.interface';
import { IAuthSocialSignInProps } from '@react/auth/interfaces/auth-social-sign-in-props.interface';

/**
 * "Continue with Google / Microsoft / GitHub": one link per provider the site has switched on and
 * configured (Settings → Integrations → Federated Login), and nothing at all when there are none.
 *
 * Each link starts the server's redirect sign-in and brings the visitor back to `?next=` (or the
 * account page); a refusal returns here with `?ssoError=<code>`, shown above the buttons.
 */
export class AuthSocialSignIn extends AuthFormBase<IAuthSocialSignInProps, IAuthSocialSignInState> {
  state: IAuthSocialSignInState = { providers: AuthSocialProvider.list(this.props.listed), error: '' };

  componentDidMount(): void {
    this.setState({ error: this.browserState.readQueryParamFromWindow('ssoError') });
    // Listed by the server with the page: the buttons are already painted, and asking again would only
    // repeat the answer. Without that list they arrive after this request, pushing the form down.
    if (this.props.listed === undefined) void this.loadProviders();
  }

  private async loadProviders(): Promise<void> {
    try {
      this.setState({ providers: AuthSocialProvider.list(await this.systemAuth.getSsoProviders({ silent: true })) });
    } catch {
      // No providers answer means no buttons: the password form still stands on its own.
    }
  }

  /** Where the provider link starts: the site's own API, with where to go after and where to report a refusal. */
  private startUrl(provider: AuthSocialProvider): string {
    const path = ApiPathUtils.versioned(ApiPathUtils.fillPath(SystemApiPaths.ALL.AUTH.SSO_START, { provider: provider.key }));
    const returnTo = LocalPathUtils.safe(this.props.next || '') || this.afterAuthPath;
    const query = new URLSearchParams({ returnTo, errorTo: this.currentPathWithoutError });
    const workspaceName = String(this.props.workspaceName ?? '').trim();
    if (workspaceName) query.set('workspaceName', workspaceName);
    return `${ApiPathUtils.absoluteUrl(RuntimeBridge.resolveApiBaseUrl(), path)}?${query.toString()}`;
  }

  private get currentPathWithoutError(): string {
    if (!Platform.isBrowser) return '';
    const params = new URLSearchParams(window.location.search);
    params.delete('ssoError');
    const search = params.toString();
    return `${SitePathUtils.pathname()}${search ? `?${search}` : ''}`;
  }

  /** English defaults for each refusal code the server sends; a locale pack translates `auth.social.errors.<code>`. */
  private static readonly ERRORS: Record<string, string> = {
    unverified_email: 'That account did not confirm its email address, so it cannot be used to sign in here.',
    confirm_email: 'One step left: we sent a link to your email address. Open it, then continue here the same way.',
    email_not_sent: 'The confirmation email could not be sent. Please try again in a few minutes.',
    no_email: 'That account has no email address we can use. Please continue another way.',
    account_exists: 'There is already an account with your email address. Please sign in the way you did before.',
    registration_closed: 'There is no account with that email address, and new accounts cannot be created here.',
    no_account: 'There is no account with that email address yet. Please sign up first.',
    account_inactive: 'This account is not active.',
    two_factor_required: 'This account uses two-step verification. Please sign in with your email and password.',
    workspace_denied: 'This account does not have access here.',
    sign_in_disabled: 'Signing in is not available at the moment.',
    not_enabled: 'Signing in with that provider is not available.',
    not_configured: 'Signing in with that provider is not available.',
    invalid_state: 'The sign-in took too long or was started elsewhere. Please try again.',
    provider_error: 'Signing in with that account did not work. Please try again.',
  };

  private get refusalMessage(): string {
    const code = this.state.error;
    const fallback = AuthSocialSignIn.ERRORS[code] ?? AuthSocialSignIn.ERRORS.provider_error;
    return this.tr(`auth.social.errors.${code in AuthSocialSignIn.ERRORS ? code : 'provider_error'}`, fallback);
  }

  private renderProvider(provider: AuthSocialProvider): ReactNode {
    return (
      <a key={provider.key} href={this.startUrl(provider)} onClick={(event) => { if (this.props.canStart && !this.props.canStart()) event.preventDefault(); }} className={`fc-auth__social-button fc-auth__social-button--${provider.key}`}>
        {this.tr('auth.social.continueWith', 'Continue with {{provider}}', { provider: provider.label })}
      </a>
    );
  }

  render(): ReactNode {
    const { providers, error } = this.state;
    if (!providers.length && !error) return null;
    return (
      <div className="fc-auth__social">
        {error ? <div className={error === 'confirm_email' ? 'fc-auth__notice' : 'fc-auth__error'} role="alert">{this.refusalMessage}</div> : null}
        {providers.length ? (
          <>
            <div className="fc-auth__divider"><span>{this.tr('auth.social.or', 'or')}</span></div>
            {providers.map((provider) => this.renderProvider(provider))}
          </>
        ) : null}
      </div>
    );
  }
}
