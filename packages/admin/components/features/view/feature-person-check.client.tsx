import { ReactNode } from 'react';
import { IFeatureAudienceRecord } from '@fromcode119/core/client';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { PersonPicker } from '@/components/ui/view/person-picker.client';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturePerson } from '@/components/features/interfaces/feature-person.interface';

/** "Would this person see it, and why": answered for the choice on screen, saved or not. */
export class FeaturePersonCheck extends PureReactor {
  @prop declare feature: IConsoleFeature;
  @prop declare audience: IFeatureAudienceRecord;
  @prop declare unsaved: boolean;

  @state private text = '';
  @state private person: IFeaturePerson | null = null;
  @state private answer: { open: boolean; reason: string } | null = null;

  componentDidUpdate(prev: { audience: IFeatureAudienceRecord }): void {
    if (this.person && JSON.stringify(prev.audience) !== JSON.stringify(this.audience)) void this.check(this.person);
  }

  @bound private onText(text: string): void {
    this.text = text;
  }

  @bound private clear(): void {
    this.person = null;
    this.answer = null;
  }

  @bound private async check(person: IFeaturePerson): Promise<void> {
    this.text = '';
    this.person = person;
    const asked = this.audience;
    const answer = await FeaturesApiClient.check(this.feature.id, person.id, asked).catch(() => null);
    if (this.person === person && asked === this.audience) this.answer = answer;
  }

  private get sentence(): string {
    if (!this.person || !this.answer) return '';
    const says = AdminI18n.t(this.answer.open ? 'settings.features.willSee' : 'settings.features.willNotSee', { person: this.person.name, feature: this.feature.name });
    const whole = `${says} ${AdminI18n.t(`settings.features.why.${this.answer.reason}`)}`;
    return this.unsaved ? AdminI18n.t('settings.features.afterSaving', { text: whole }) : whole;
  }

  render(): ReactNode {
    const sentence = this.sentence;
    return (
      <div className="fc-field-stack">
        <PersonPicker search={FeaturesApiClient.people} label={AdminI18n.t('settings.features.checkPerson')} placeholder={AdminI18n.t('settings.features.personName')}
          chosen={this.person ? [this.person] : []} text={this.text} onText={this.onText} onAdd={this.check} onRemove={this.clear} />
        {sentence ? <p className="fc-settings-row__desc" role="status">{sentence}</p> : null}
      </div>
    );
  }
}
