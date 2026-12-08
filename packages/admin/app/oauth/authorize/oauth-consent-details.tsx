import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';

import { IOAuthConsent } from '@/app/oauth/authorize/interfaces/oauth-consent.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The facts a person approves: that the app's name is only what it calls itself, which site, which
 * areas — each named by the extension it opens, with the raw scope beside it — and where the browser
 * goes back to. Nothing here is decoration; every line is something the person is agreeing to.
 */
export class OAuthConsentDetails extends PureReactor {
  declare props: Pick<OAuthConsentDetails, 'consent'>;

  @prop declare consent: IOAuthConsent;

  private scopeLabel(scope: IOAuthConsent['scopes'][number]): string {
    if (scope.whole && scope.extension) return AdminI18n.t('oauth.scopeExtension', { extension: scope.extension });
    if (scope.whole) return AdminI18n.t('oauth.scopeArea', { area: scope.scope.slice(0, -2) });
    return AdminI18n.t('oauth.scopeTool', { tool: scope.scope });
  }

  render(): ReactNode {
    const { client, scopes } = this.consent;
    return (
      <div className="fc-login__grant">
        {client.verified ? null : (
          <p className="fc-login__grant-note">
            <FrameworkIcons.Alert size={15} aria-hidden="true" />
            <span>{AdminI18n.t('oauth.unverified', { app: client.name })}</span>
          </p>
        )}
        <p className="fc-login__grant-label">{AdminI18n.t('oauth.willBeAbleTo')}</p>
        <ul className="fc-login__scopes">
          {scopes.map((scope) => (
            <li key={scope.scope} className="fc-login__scope">
              <FrameworkIcons.Check size={15} aria-hidden="true" />
              <span>{this.scopeLabel(scope)}</span>
              <code className="fc-login__scope-code">{scope.scope}</code>
            </li>
          ))}
        </ul>
        <p className="fc-login__grant-return">{AdminI18n.t('oauth.returnsTo', { host: client.returnHost })}</p>
      </div>
    );
  }
}
