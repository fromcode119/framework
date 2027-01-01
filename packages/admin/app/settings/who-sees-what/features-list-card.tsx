import { ReactNode } from 'react';
import { FeatureAudienceKind } from '@fromcode119/core/client';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { DataTable } from '@/components/ui/view/data-table.client';
import { EmptyState } from '@/components/ui/view/empty-state.client';
import { ListShell } from '@/components/ui/view/list-shell.client';
import { SearchField } from '@/components/ui/view/search-field.client';
import { StateBadge } from '@/components/ui/view/state-badge.client';
import { Tabs } from '@/components/ui/view/tabs.client';
import { SearchWords } from '@/lib/search-words';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeatureAudienceText } from '@/components/features/feature-audience-text';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** Everything on the site that can be open to some people only, and to whom it is now. */
export class FeaturesListCard extends PureReactor {
  private static readonly TABS = ['all', 'notOpen', 'open'];

  @prop declare overview: IFeaturesOverview;
  @prop declare onOpen: (feature: IConsoleFeature) => void;

  @state private tab = 'all';
  @state private search = '';

  @bound private chooseTab(tab: string): void {
    this.tab = tab;
  }

  @bound private onSearch(search: string): void {
    this.search = search;
  }

  private get shown(): IConsoleFeature[] {
    const typed = new SearchWords(this.search);
    return this.overview.features.filter((feature) => {
      const open = feature.audience.kind === FeatureAudienceKind.EVERYONE.value;
      return (this.tab === 'all' || (this.tab === 'open') === open) && typed.in(feature.name, feature.owner.name);
    });
  }

  private get columns(): any[] {
    return [
      { header: AdminI18n.t('users.name'), id: 'name', className: 'fc-dt-fill', accessor: (feature: IConsoleFeature) => (
        <div className="fc-feature-name"><span>{feature.name}</span>{feature.description ? <small>{feature.description}</small> : null}</div>
      ) },
      { header: AdminI18n.t('settings.features.partOf'), id: 'owner', className: 'fc-feature-count', accessor: (feature: IConsoleFeature) => feature.owner.name },
      { header: AdminI18n.t('settings.features.whoSees'), id: 'who', className: 'fc-feature-who', accessor: (feature: IConsoleFeature) => (
        <StateBadge tone={FeatureAudienceText.toneOf(feature)}>{FeatureAudienceText.ofFeature(feature, this.overview)}</StateBadge>
      ) },
      { header: AdminI18n.t('settings.features.changed'), id: 'changed', accessor: (feature: IConsoleFeature) => FeatureAudienceText.date(feature.changedAt) },
    ];
  }

  render(): ReactNode {
    const shown = this.shown;
    if (!this.overview.features.length) {
      return <ListShell><EmptyState icon={<FrameworkIcons.Eye size={18} />} title={AdminI18n.t('settings.features.none')} /></ListShell>;
    }
    return (
      <ListShell title={AdminI18n.t('settings.features.listTitle')} count={shown.length}
        lead={<Tabs value={this.tab} onChange={this.chooseTab} tabs={FeaturesListCard.TABS.map((id) => ({ id, label: AdminI18n.t(`settings.features.${id}`) }))} />}
        tools={<SearchField value={this.search} onChange={this.onSearch} placeholder={AdminI18n.t('settings.features.search')} />}>
        {shown.length
          ? <DataTable columns={this.columns} data={shown as any} onRowClick={this.onOpen as any} />
          : <EmptyState icon={<FrameworkIcons.Search size={18} />} title={AdminI18n.t(`settings.features.${this.search.trim() ? 'nothingFound' : this.tab === 'open' ? 'noneOpen' : 'allOpen'}`)} />}
      </ListShell>
    );
  }
}
