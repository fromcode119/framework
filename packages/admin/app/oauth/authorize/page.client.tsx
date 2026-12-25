import { FormEvent, ReactElement } from 'react';
import { state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { OAuthPathConstants } from '@fromcode119/core/client';

import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { Spinner } from '@/components/ui/view/spinner.client';
import { LoginShell } from '@/app/login/login-shell';
import { LoginPageHeader } from '@/app/login/login-page-header';
import { LoginSubmit } from '@/app/login/login-submit';
import { LoginNotice } from '@/app/login/login-notice';
import { LoginNoticeTone } from '@/app/login/enums/login-notice-tone.enum';
import { ILoginHelp } from '@/app/login/interfaces/login-help.interface';
import { OAuthConsentDetails } from '@/app/oauth/authorize/oauth-consent-details';
import { IOAuthConsent } from '@/app/oauth/authorize/interfaces/oauth-consent.interface';

/**
 * "<App> wants access to <site>" — the consent step of the platform's own OAuth sign-in.
 *
 * Drawn in the signed-out frame, like every screen an outside party sends a person to, because the
 * app opened it in the person's browser and the console around it would mean nothing there. The page
 * asks the api about the request with the person's session; without one it sends them to sign in by
 * any method the site offers, with the way back to this exact request. The decision is a POST under
 * the session and its CSRF token, and the answer is the address to send the browser to: the app's
 * own return address, with a one-time code on Allow and `access_denied` on Deny.
 */
export class OAuthAuthorizePage extends AdminComponent {
  @state consent: IOAuthConsent | null = null;
  @state error = '';
  @state isLoading = true;
  @state isDeciding = false;
  @state finished = '';

  private mounted = false;

  async componentDidMount(): Promise<void> {
    this.mounted = true;
    try {
      const consent = await AdminApi.get(`${OAuthPathConstants.API.AUTHORIZE}${window.location.search}`, { noDedupe: true });
      if (this.mounted) this.consent = consent;
    } catch (err: any) {
      if (err?.status === 401) {
        this.router.replace(`${AdminConstants.ROUTES.AUTH.LOGIN}?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`);
        return;
      }
      if (this.mounted) this.error = OAuthAuthorizePage.reason(err);
    } finally {
      if (this.mounted) this.isLoading = false;
    }
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private static reason(err: any): string {
    return String(err?.data?.error_description || err?.message || AdminI18n.t('oauth.failed'));
  }

  private get params(): Record<string, string> {
    return Object.fromEntries(new URLSearchParams(window.location.search).entries());
  }

  private async decide(allow: boolean): Promise<void> {
    this.isDeciding = true;
    this.error = '';
    try {
      const answer = await AdminApi.post(OAuthPathConstants.API.AUTHORIZE, { ...this.params, decision: allow ? 'allow' : 'deny' });
      this.finished = allow ? AdminI18n.t('oauth.allowed', { app: this.consent?.client.name || '' }) : AdminI18n.t('oauth.denied');
      window.location.assign(String(answer?.redirectTo || ''));
    } catch (err: any) {
      this.error = OAuthAuthorizePage.reason(err);
    } finally {
      this.isDeciding = false;
    }
  }

  private allow(event: FormEvent): void {
    event.preventDefault();
    void this.decide(true);
  }

  private get help(): ILoginHelp {
    // An administrator disconnects apps in the console; everyone else in their own account on the site.
    const admin = Boolean(this.auth.user?.roles?.includes('admin'));
    const place = [AdminI18n.t('nav.items.settings'), AdminI18n.t('settings.integrations.integrations'), 'MCP'].join(' → ');
    return {
      title: AdminI18n.t('oauth.help.title'),
      items: [AdminI18n.t('oauth.help.item1'), AdminI18n.t('oauth.help.item2'), admin ? AdminI18n.t('oauth.help.item3', { place }) : AdminI18n.t('oauth.help.item3Own')],
    };
  }

  private get heading(): { title: string; subtitle: string } {
    const consent = this.consent;
    if (!consent) return { title: AdminI18n.t('oauth.cannotTitle'), subtitle: '' };
    const site = consent.site?.host || AdminI18n.t('oauth.thisSite');
    return {
      title: AdminI18n.t('oauth.title', { app: consent.client.name, site }),
      subtitle: AdminI18n.t('oauth.signedInAs', { account: consent.account }),
    };
  }

  /** Signs this account out and comes back to the same request, for an account that may use more. */
  private async switchAccount(): Promise<void> {
    const back = `${window.location.pathname}${window.location.search}`;
    await this.auth.logout();
    this.router.replace(`${AdminConstants.ROUTES.AUTH.LOGIN}?next=${encodeURIComponent(back)}`);
  }

  private renderBody(): ReactElement {
    if (this.consent) return this.renderDecision(this.consent);
    return <LoginNotice message={this.error} tone={LoginNoticeTone.ERROR} />;
  }

  private renderDecision(consent: IOAuthConsent): ReactElement {
    if (this.finished) return <LoginNotice message={this.finished} tone={LoginNoticeTone.OK} />;
    // Nothing the app asks for is open to this account: there is nothing to allow, only to refuse or
    // to come back with an account that may use more.
    const usable = consent.scopes.some((scope) => scope.usable > 0);
    return (
      <form onSubmit={(event) => this.allow(event)} className="fc-login__form" noValidate>
        <LoginNotice message={this.error} tone={LoginNoticeTone.ERROR} />
        {usable ? null : <p className="fc-login__grant-note"><FrameworkIcons.Info size={15} aria-hidden="true" /><span>{AdminI18n.t('oauth.nothingYours', { account: consent.account })}</span></p>}
        <OAuthConsentDetails consent={consent} />
        {usable ? <LoginSubmit label={AdminI18n.t('oauth.allow')} isLoading={this.isDeciding} /> : null}
        <Button type="button" variant={ButtonVariant.SECONDARY} block disabled={this.isDeciding} onClick={() => this.decide(false)}>{AdminI18n.t('oauth.deny')}</Button>
        {usable ? null : <Button type="button" variant={ButtonVariant.SECONDARY} block onClick={() => this.switchAccount()}>{AdminI18n.t('oauth.otherAccount')}</Button>}
      </form>
    );
  }

  render(): ReactElement {
    if (this.isLoading) {
      return (
        <div className="fc-login" role="status" aria-label={AdminI18n.t('login.checking')}>
          <Spinner />
        </div>
      );
    }
    const heading = this.heading;
    return (
      <LoginShell help={this.help}>
        <LoginPageHeader title={heading.title} subtitle={heading.subtitle} />
        {this.renderBody()}
      </LoginShell>
    );
  }
}
