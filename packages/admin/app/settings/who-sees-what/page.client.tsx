import { ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { LoadErrorPanel } from '@/components/ui/view/load-error-panel.client';
import { Loader } from '@/components/ui/view/loader.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeaturePageLink } from '@/components/features/feature-page-link';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { FeatureAudienceSheet } from '@/components/features/view/feature-audience-sheet.client';
import { FeaturesListCard } from '@/app/settings/who-sees-what/features-list-card';
import { UnusedFeaturesCard } from '@/app/settings/who-sees-what/unused-features-card';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturePerson } from '@/components/features/interfaces/feature-person.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** Settings → Who sees what: a feature can be open to nobody, to some people or to everyone, so it is tried out before the site's visitors get it. */
export class WhoSeesWhatPage extends AdminComponent {
  @state overview: IFeaturesOverview | null = null;
  @state loadError = '';
  @state editing: IConsoleFeature | null = null;
  @state isOpen = false;
  /** Every opening starts from what is saved. */
  @state opened = 0;

  componentDidMount(): void {
    void this.load();
  }

  @bound async load(): Promise<void> {
    this.loadError = '';
    try {
      const overview = await FeaturesApiClient.overview();
      this.overview = overview;
      const asked = FeaturePageLink.take();
      const feature = overview.features.find((one) => one.id === asked);
      if (feature) this.open(feature);
    } catch (error: any) {
      this.loadError = error?.message || AdminI18n.t('common.unknownError');
    }
  }

  @bound open(feature: IConsoleFeature): void {
    this.editing = feature;
    this.opened += 1;
    this.isOpen = true;
  }

  @bound close(): void {
    this.isOpen = false;
  }

  @bound saved(feature: IConsoleFeature, people: readonly IFeaturePerson[]): void {
    const overview = this.overview!;
    this.overview = { ...overview, people: [...overview.people, ...people], features: overview.features.map((one) => (one.id === feature.id ? feature : one)) };
    this.isOpen = false;
  }

  @bound removed(id: string): void {
    const overview = this.overview!;
    this.overview = { ...overview, unused: overview.unused.filter((one) => one.id !== id) };
  }

  render(): ReactNode {
    const { overview, editing } = this;
    if (!overview) {
      return this.loadError
        ? <div className="p-6"><LoadErrorPanel title={AdminI18n.t('nav.panel.who-sees-what')} message={this.loadError} onRetry={this.load} /></div>
        : <Loader label={AdminI18n.t('common.loading')} />;
    }
    return (
      <div className="flex flex-col h-full">
        <CompactPageHeader theme={this.theme} icon={<FrameworkIcons.Eye size={18} strokeWidth={2} />}
          title={AdminI18n.t('nav.panel.who-sees-what')} subtitle={AdminI18n.t('settings.features.subtitle')} />
        <div className="py-6 w-full fc-page-stack">
          <FeaturesListCard overview={overview} onOpen={this.open} />
          {overview.unused.length ? <UnusedFeaturesCard overview={overview} onRemoved={this.removed} /> : null}
        </div>
        {editing ? <FeatureAudienceSheet key={this.opened} isOpen={this.isOpen} feature={editing} overview={overview} onClose={this.close} onSaved={this.saved} /> : null}
      </div>
    );
  }
}
