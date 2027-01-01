import { ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { DataTable } from '@/components/ui/view/data-table.client';
import { ListShell } from '@/components/ui/view/list-shell.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeatureAudienceText } from '@/components/features/feature-audience-text';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';
import { IUnusedFeature } from '@/components/features/interfaces/unused-feature.interface';

/** Choices kept for features the site no longer has. They open nothing; here they can be cleared. */
export class UnusedFeaturesCard extends PureReactor {
  @prop declare overview: IFeaturesOverview;
  @prop declare onRemoved: (id: string) => void;

  @state private removing = '';

  @bound private async remove(feature: IUnusedFeature): Promise<void> {
    this.removing = feature.id;
    try {
      await FeaturesApiClient.remove(feature.id);
      this.onRemoved(feature.id);
    } finally {
      this.removing = '';
    }
  }

  private get columns(): any[] {
    return [
      { header: AdminI18n.t('users.name'), id: 'name', className: 'fc-dt-fill', accessor: (feature: IUnusedFeature) => feature.name },
      { header: AdminI18n.t('settings.features.partOf'), id: 'owner', className: 'fc-feature-count', accessor: (feature: IUnusedFeature) => feature.owner },
      { header: AdminI18n.t('settings.features.whoSees'), id: 'who', accessor: (feature: IUnusedFeature) => FeatureAudienceText.of(feature.audience, this.overview) },
    ];
  }

  render(): ReactNode {
    return (
      <ListShell title={AdminI18n.t('settings.features.unused')} subtitle={AdminI18n.t('settings.features.unusedHelp')} count={this.overview.unused.length}>
        <DataTable columns={this.columns} data={this.overview.unused as any} actions={(feature: any) => (
          <Button type="button" variant={ButtonVariant.OUTLINE} isLoading={this.removing === feature.id} onClick={() => void this.remove(feature)}>{AdminI18n.t('common.remove')}</Button>
        )} />
      </ListShell>
    );
  }
}
