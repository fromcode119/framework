import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Who saw the feature before the last change, and the way back to it. */
export class FeatureAudienceBefore extends PureReactor {
  @prop declare value: string;
  @prop declare saving: boolean;
  @prop declare onPutBack: () => void;

  render(): ReactNode {
    return (
      <div className="fc-feature-before">
        <span>{AdminI18n.t('settings.features.before', { value: this.value })}</span>
        <Button type="button" variant={ButtonVariant.OUTLINE} disabled={this.saving} onClick={this.onPutBack}>{AdminI18n.t('settings.features.putBack')}</Button>
      </div>
    );
  }
}
