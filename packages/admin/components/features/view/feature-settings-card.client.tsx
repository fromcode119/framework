import { ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { Card } from '@/components/ui/view/card.client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { StateBadge } from '@/components/ui/view/state-badge.client';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeatureAudienceText } from '@/components/features/feature-audience-text';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { FeatureAudienceSheet } from '@/components/features/view/feature-audience-sheet.client';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturePerson } from '@/components/features/interfaces/feature-person.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** An extension's own features among its settings: the same choice Settings → Who sees what holds. Nothing when it declares none. */
export class FeatureSettingsCard extends PureReactor {
  @prop declare ownerKind: string;
  @prop declare ownerSlug: string;
  /** The settings tab on screen and every tab there is, so a choice stands on its own tab. */
  @prop declare tab?: string;
  @prop declare tabs?: readonly string[];

  @state private overview: IFeaturesOverview | null = null;
  @state private editing: IConsoleFeature | null = null;
  @state private isOpen = false;
  /** Every opening starts from what is saved. */
  @state private opened = 0;

  async componentDidMount(): Promise<void> {
    this.overview = await FeaturesApiClient.overview().catch(() => null);
  }

  private open(feature: IConsoleFeature): void {
    this.editing = feature;
    this.opened += 1;
    this.isOpen = true;
  }

  @bound private close(): void {
    this.isOpen = false;
  }

  @bound private saved(feature: IConsoleFeature, people: readonly IFeaturePerson[]): void {
    const overview = this.overview!;
    this.overview = { ...overview, people: [...overview.people, ...people], features: overview.features.map((one) => (one.id === feature.id ? feature : one)) };
    this.isOpen = false;
  }

  private isHere(feature: IConsoleFeature): boolean {
    if (feature.owner.kind !== this.ownerKind || feature.owner.slug !== this.ownerSlug) return false;
    const tabs = this.tabs ?? [];
    return !tabs.length || (tabs.includes(feature.settingsTab) ? feature.settingsTab : tabs[0]) === this.tab;
  }

  render(): ReactNode {
    const { overview, editing } = this;
    const own = (overview?.features ?? []).filter((feature) => this.isHere(feature));
    if (!overview || !own.length) return null;
    return (
      <Card noPadding className="mb-3">
        <div className={AdminClass.of('settings-fields')}>
          {own.map((feature) => (
            <SettingRow key={feature.id} title={AdminI18n.t('settings.features.rowTitle', { feature: feature.name })} description={AdminI18n.t('settings.features.rowHelp')}>
              <div className="fc-feature-choice">
                <StateBadge tone={FeatureAudienceText.tone(feature.audience)}>{FeatureAudienceText.of(feature.audience, overview)}</StateBadge>
                <Button type="button" variant={ButtonVariant.OUTLINE} onClick={() => this.open(feature)}>{AdminI18n.t('settings.features.change')}</Button>
              </div>
            </SettingRow>
          ))}
        </div>
        {editing ? <FeatureAudienceSheet key={this.opened} isOpen={this.isOpen} feature={editing} overview={overview} onClose={this.close} onSaved={this.saved} /> : null}
      </Card>
    );
  }
}
