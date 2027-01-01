import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** What happens with people who have no account when only a part of everybody sees something. */
export class FeatureVisitorsNote extends PureReactor {
  /** Whether the site asks its visitors to agree to be counted. */
  @prop declare areAsked: boolean;

  render(): ReactNode {
    return (
      <div className="fc-field-stack">
        <span className="fc-field-label">{AdminI18n.t('settings.features.visitors')}</span>
        <p className="fc-settings-row__desc">{AdminI18n.t(this.areAsked ? 'settings.features.visitorsAsked' : 'settings.features.visitorsNotAsked')}</p>
      </div>
    );
  }
}
