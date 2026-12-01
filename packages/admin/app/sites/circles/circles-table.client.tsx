import type { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { DataTable } from '@/components/ui/view/data-table.client';
import { Column } from '@/components/ui/column';
import { CircleRecord } from '@/lib/tenants/circle-record';
import { SiteRecord } from '@/lib/tenants/site-record';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** The circles list. Presentational: every action is a callback into the page. */
export class CirclesTable extends PureReactor {
  @prop declare circles: CircleRecord[];
  @prop declare sites: SiteRecord[];
  @prop declare onEdit: (circle: CircleRecord) => void;
  @prop declare onDelete: (circle: CircleRecord) => void;

  private siteNames(circle: CircleRecord): ReactNode {
    const names = this.sites.filter((site) => circle.siteIds.includes(site.id)).map((site) => site.slug);
    return names.length ? names.join(', ') : <span className="fc-sites__none">{AdminI18n.t('circles.noSites')}</span>;
  }

  private get columns(): Column<CircleRecord>[] {
    return [
      { id: 'name', header: AdminI18n.t('circles.name'), accessor: (circle) => <span className="fc-sites__slug">{circle.name}</span> },
      { id: 'sites', header: AdminI18n.t('circles.sites'), accessor: (circle) => this.siteNames(circle) },
    ];
  }

  private renderActions(circle: CircleRecord): ReactNode {
    return (
      // The row itself opens the circle; a click on one of its buttons must not ALSO do that.
      <div className="fc-sites__row-actions fc-circles__row-actions" onClick={(event) => event.stopPropagation()}>
        <Button size={FieldSize.SM} variant={ButtonVariant.GHOST} onClick={() => this.onEdit(circle)} icon={<FrameworkIcons.Settings size={13} />}>{AdminI18n.t('circles.edit')}</Button>
        <Button size={FieldSize.SM} variant={ButtonVariant.GHOST} className="fc-sites__delete" onClick={() => this.onDelete(circle)} icon={<FrameworkIcons.Trash size={13} />}>{AdminI18n.t('circles.delete')}</Button>
      </div>
    );
  }

  render(): ReactNode {
    return (
      <DataTable
        columns={this.columns}
        data={this.circles}
        actions={(circle: CircleRecord) => this.renderActions(circle)}
        stickyActions={false}
        onRowClick={this.onEdit}
        emptyMessage={AdminI18n.t('circles.empty')}
      />
    );
  }
}
