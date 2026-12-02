import type { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { CircleRecognition, CircleSignInPage } from '@fromcode119/core/client';
import { Select } from '@/components/ui/view/select.client';
import { SiteRecord } from '@/lib/tenants/site-record';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** How people sign in across the circle: which page, through which site, and when they are recognised. */
export class CircleSignInFields extends PureReactor {
  /** The sites ticked for the circle: only one of them can hold the sign-in. */
  @prop declare sites: SiteRecord[];
  @prop declare signInPage: string;
  @prop declare signInSiteId: string;
  @prop declare recognition: string;
  @prop declare onSignInPage: (value: string) => void;
  @prop declare onSignInSite: (value: string) => void;
  @prop declare onRecognition: (value: string) => void;

  render(): ReactNode {
    return (
      <fieldset className="fc-circles__sites fc-form-stack">
        <legend className="fc-circles__legend">{AdminI18n.t('circles.signIn')}</legend>
        {this.sites.length < 2 ? <p className="fc-circles__hint">{AdminI18n.t('circles.signInNeedsTwo')}</p> : null}
        <Select
          label={AdminI18n.t('circles.signInPage')}
          value={this.signInPage}
          onChange={this.onSignInPage}
          options={[
            { value: String(CircleSignInPage.OWN.value), label: AdminI18n.t('circles.signInPageOwn') },
            { value: String(CircleSignInPage.COMMON.value), label: AdminI18n.t('circles.signInPageCommon') },
          ]}
        />
        <Select
          label={AdminI18n.t('circles.signInSite')}
          value={this.signInSiteId}
          onChange={this.onSignInSite}
          options={this.sites.map((site) => ({ value: site.id, label: site.primaryHost || site.slug }))}
        />
        <Select
          label={AdminI18n.t('circles.recognition')}
          value={this.recognition}
          onChange={this.onRecognition}
          options={[
            { value: String(CircleRecognition.IMMEDIATE.value), label: AdminI18n.t('circles.recognitionImmediate') },
            { value: String(CircleRecognition.ON_SIGN_IN.value), label: AdminI18n.t('circles.recognitionOnSignIn') },
          ]}
        />
      </fieldset>
    );
  }
}
