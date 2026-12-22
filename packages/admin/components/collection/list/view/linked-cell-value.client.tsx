import { ReactNode } from 'react';
import { prop, state, watch } from '@fromcode119/react-class-components';
import { IRecordsHubItem } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { CollectionRecordLinksDeclaration } from '@/components/collection/edit/collection-record-links-declaration';
import { RowLinksSource } from '@/components/collection/list/row-links-source';
import { RecordPanels } from '@/components/record-panel/record-panels';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** A row's linked record — an order's invoice — by its own name; it opens over the list. */
export class LinkedCellValue extends AdminComponent {
  @prop declare collection: any;
  @prop declare part: string;
  @prop declare row: Record<string, any>;

  @state private items: IRecordsHubItem[] = [];
  @state private failed = false;
  private asked = '';
  private alive = false;

  componentDidMount(): void {
    this.alive = true;
    void this.ask();
  }

  componentWillUnmount(): void {
    this.alive = false;
  }

  @watch('row', 'part')
  protected onRowChanged(): void { void this.ask(); }

  private async ask(): Promise<void> {
    const links = CollectionRecordLinksDeclaration.of(this.collection, this.row || {}, String(this.row?.id ?? ''));
    // A row saved again may have gained its linked record: `updatedAt` makes it a new question.
    const key = `${links?.reloadKey ?? '-'}:${this.part}:${String(this.row?.updatedAt ?? '')}`;
    if (key === this.asked) return;
    this.asked = key;
    try {
      const items = await RowLinksSource.of(links, this.part);
      if (this.alive && this.asked === key) { this.items = items; this.failed = false; }
    } catch {
      if (this.alive && this.asked === key) this.failed = true;
    }
  }

  private readonly open = (event: any): void => {
    // The row opens its own record on a click; this one opens the linked record instead.
    event.stopPropagation();
    const href = this.items[0]?.href;
    if (href) RecordPanels.shared.follow(href, (address) => this.router.push(address));
  };

  render(): ReactNode {
    if (this.failed) return <span title={AdminI18n.t('collection.list.loadFailed')}>?</span>;
    const [first, ...rest] = this.items;
    if (!first) return <>-</>;
    const title = rest.length ? `${first.title} +${rest.length}` : first.title;
    return first.href
      ? <button type="button" className={AdminClass.of('cell-link')} title={first.status} onClick={this.open}>{title}</button>
      : <>{title}</>;
  }
}
