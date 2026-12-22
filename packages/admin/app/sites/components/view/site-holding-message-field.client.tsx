import { ChangeEvent, ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { TextArea } from '@/components/ui/view/text-area.client';
import { SiteFormValues } from '@/app/sites/site-form-values';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** What the visitors of a site that is not open yet are told, in place of the framework's own line. */
export class SiteHoldingMessageField extends PureReactor {
  @prop declare values: SiteFormValues;
  @prop declare onChange: (patch: Partial<SiteFormValues>) => void;

  @bound private onMessage(e: ChangeEvent<HTMLTextAreaElement>): void {
    this.onChange({ holdingMessage: e.target.value });
  }

  render(): ReactNode {
    return (
      <div className="fc-site-form__block">
        <TextArea label={AdminI18n.t('sites.holdingMessage')} value={this.values.holdingMessage} onChange={this.onMessage} />
        <p className="fc-site-form__hint">{AdminI18n.t('sites.holdingMessageHint')}</p>
      </div>
    );
  }
}
