import { ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { NumberStepper } from '@/components/ui/number-stepper';
import { Switch } from '@/components/ui/view/switch.client';
import { SiteDaysOffField } from '@/app/sites/components/view/site-days-off-field.client';
import { SiteFormValues } from '@/app/sites/site-form-values';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Whether a site sold at sign-up is built before its buyer sees it, how soon, and what happens when their plan ends. */
export class SiteBuildFirstFields extends PureReactor {
  @prop declare values: SiteFormValues;
  @prop declare onChange: (values: SiteFormValues) => void;

  @bound private onHeld(signupHeld: boolean): void {
    this.onChange(this.values.with({ signupHeld }));
  }

  @bound private onCloses(signupCloses: boolean): void {
    this.onChange(this.values.with({ signupCloses }));
  }

  @bound private onHours(hours: number | string): void {
    this.onChange(this.values.with({ signupReadyHours: Math.max(Number(hours) || 0, 0) }));
  }

  @bound private onArchiveDays(days: number | string): void {
    this.onChange(this.values.with({ signupArchiveDays: Math.max(Number(days) || 0, 0) }));
  }

  @bound private onDaysOff(signupDaysOff: string[]): void {
    this.onChange(this.values.with({ signupDaysOff }));
  }

  render(): ReactNode {
    return (
      <>
        <Switch checked={this.values.signupHeld} onChange={this.onHeld} label={AdminI18n.t('sites.signupHeld')} description={AdminI18n.t('sites.signupHeldHint')} />
        {this.values.signupHeld ? (
          <div className="grid gap-1 sm:max-w-xs">
            <span className="fc-sites__text">{AdminI18n.t('sites.signupReadyHours')}</span>
            <NumberStepper value={this.values.signupReadyHours || ''} onChange={this.onHours} min={0} step={1} />
          </div>
        ) : null}
        {this.values.signupHeld && this.values.signupReadyHours ? <SiteDaysOffField days={this.values.signupDaysOff} onChange={this.onDaysOff} /> : null}
        <Switch checked={this.values.signupCloses} onChange={this.onCloses} label={AdminI18n.t('sites.signupCloses')} description={AdminI18n.t('sites.signupClosesHint')} />
        {this.values.signupCloses ? (
          <div className="grid gap-1 sm:max-w-xs">
            <span className="fc-sites__text">{AdminI18n.t('sites.signupArchiveDays')}</span>
            <NumberStepper value={this.values.signupArchiveDays || ''} onChange={this.onArchiveDays} min={0} step={1} />
            <p className="fc-site-form__hint">{AdminI18n.t('sites.signupArchiveDaysHint')}</p>
          </div>
        ) : null}
      </>
    );
  }
}
