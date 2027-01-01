import { ChangeEvent, ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { ThemeMode } from '@fromcode119/core/client';
import { DateTimePicker } from '@/components/ui/date-time-picker/view/index.client';
import { Select } from '@/components/ui/view/select.client';
import { TextArea } from '@/components/ui/view/text-area.client';
import { SiteFormValues } from '@/app/sites/site-form-values';
import { TimezoneUtils } from '@/lib/timezone';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** What the visitors of a site that is not open yet are told, in place of the framework's own line. */
export class SiteHoldingMessageField extends PureReactor {
  @prop declare theme: ThemeMode;
  @prop declare values: SiteFormValues;
  @prop declare onChange: (patch: Partial<SiteFormValues>) => void;

  @bound private onMessage(e: ChangeEvent<HTMLTextAreaElement>): void {
    this.onChange({ holdingMessage: e.target.value });
  }

  @bound private onReadyAt(readyAt: string | null): void {
    this.onChange({ holdingReadyAt: readyAt ?? '' });
  }

  @bound private onStage(stage: string): void {
    this.onChange({ holdingStage: stage });
  }

  /** Why it is closed, since when, and since when it is archived. */
  private get closing(): string {
    const { closedAt, archivedAt } = this.values;
    return [
      AdminI18n.t('sites.closedByPlan'),
      closedAt ? AdminI18n.t('sites.closedSince', { date: TimezoneUtils.formatSystemDateOnly(closedAt) }) : '',
      archivedAt ? AdminI18n.t('sites.archivedSince', { date: TimezoneUtils.formatSystemDateOnly(archivedAt) }) : '',
    ].filter(Boolean).join(' ');
  }

  render(): ReactNode {
    return (
      <div className="fc-site-form__block">
        {this.values.closedByPlan ? <p className="fc-site-form__hint">{this.closing}</p> : null}
        {this.values.holdingStages.length > 0 ? (
          <Select theme={this.theme} label={AdminI18n.t('sites.holdingStage')} value={this.values.holdingStage} onChange={this.onStage} options={this.values.holdingStages} />
        ) : null}
        <span className="fc-site-form__hint">{AdminI18n.t('sites.holdingReadyAt')}</span>
        <DateTimePicker value={this.values.holdingReadyAt} onChange={this.onReadyAt} />
        <TextArea label={AdminI18n.t('sites.holdingMessage')} value={this.values.holdingMessage} onChange={this.onMessage} />
        <p className="fc-site-form__hint">{AdminI18n.t('sites.holdingMessageHint')}</p>
      </div>
    );
  }
}
