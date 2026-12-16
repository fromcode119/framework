import { CollectionAccess } from '@/lib/collection-access';
import { ThemeMode } from '@fromcode119/core/client';
import { MouseEvent, ReactNode } from 'react';
import { AdminLink } from '@/components/view/admin-link.client';
import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { Slot, FrameworkIcons } from '@fromcode119/react';
import { Archive, ArchiveRestore, Copy, SlidersHorizontal } from 'lucide-react';
import { CollectionArchive } from '@fromcode119/core/client';
import { Dropdown } from '@/components/ui/view/dropdown.client';
import { HorizontalAlign } from '@/components/ui/enums/horizontal-align.enum';
import { DropdownItemVariant } from '@/components/ui/enums/dropdown-item-variant.enum';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { AdminCollectionUtils } from '@/lib/collection-utils';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { SitePreviewLauncher } from '@/lib/tenants/site-preview-launcher';
import { NotificationContextStore } from '@/components/view/notification-context-store.client';
import { INotificationContextType } from '@/components/interfaces/notification-context-type.interface';
import { NotificationType } from '@/components/enums/notification-type.enum';

/**
 * A record's actions, each in exactly one place: a plugin's own row actions ("Payment received") in view,
 * everything else — quick edit, open on site, duplicate, archive, delete — in the ⋯ menu. In the table the
 * row and its title open the record, so there is no separate edit icon; a card keeps one, as its only link.
 */
export class CollectionListRowActions extends PureReactor {
  /** JSX props — the declared @prop fields, so call sites are type-checked without a <Props> generic. */
  declare props: Pick<CollectionListRowActions, 'row' | 'collection' | 'pluginSlug' | 'slug' | 'slotSlug' | 'resolvedSlug' | 'theme' | 'frontendUrl' | 'permalinkStructure' | 'pluginSettings' | 'quickEditExpandedId' | 'onQuickEditOpen' | 'onDelete' | 'onArchive' | 'onNavigate' | 'onRowChanged' | 'access' | 'compact' | 'quickEditable'>;

  @prop declare row: any;
  @prop declare collection: any;
  @prop declare pluginSlug: string;
  @prop declare slug: string;
  @prop declare slotSlug: string;
  @prop declare resolvedSlug: string;
  @prop declare theme: ThemeMode;
  @prop declare frontendUrl: string;
  @prop declare permalinkStructure?: string;
  @prop declare pluginSettings: Record<string, any>;
  @prop declare quickEditExpandedId: string | null;
  @prop declare onQuickEditOpen: (row: any, event?: MouseEvent) => void;
  @prop declare onDelete: (id: string) => void;
  @prop declare onArchive?: (id: string, archiving: boolean) => void;
  /** Goes to an admin path, as a link would — the menu's items are buttons, not links. */
  @prop declare onNavigate: (href: string) => void;
  /** Whether the collection offers any field to quick edit; with none, the button would open an empty form. */
  @prop declare quickEditable: boolean;
  /** Reloads the list — handed to a plugin's row action as `refresh`, for after it changed the record. */
  @prop declare onRowChanged: () => void;
  /** What the signed-in user may do to this record — decides which actions are offered. */
  @prop declare access: CollectionAccess;
  /** The card: the plugin's row actions, quick edit, edit and the menu — open-on-site and duplicate move into the menu. */
  @prop declare compact?: boolean;

  static contextType = NotificationContextStore.context;
  declare context: INotificationContextType | undefined;

  private static readonly ICON = 'inline-flex items-center justify-center w-9 h-9 rounded-lg transition-colors fc-tone-muted fc-tone-hover-brand-soft fc-tone-hover-brand';

  private get rowId(): string {
    return String(this.row?.id ?? '');
  }

  private get previewUrl(): string {
    if (!AdminCollectionUtils.supportsPreview(this.collection)) return '';
    return AdminCollectionUtils.generatePreviewUrl(this.frontendUrl, this.row, this.collection, this.permalinkStructure, this.pluginSettings);
  }

  private get duplicateHref(): string {
    return `/${this.pluginSlug}/${this.slug}/new?duplicateFrom=${encodeURIComponent(this.rowId)}`;
  }

  private get menuItems(): IDropdownItem[] {
    const items: IDropdownItem[] = [];
    const previewUrl = this.previewUrl;
    if (this.access.canUpdate && this.quickEditable) {
      const expanded = this.quickEditExpandedId === this.rowId;
      items.push({ label: AdminI18n.t(expanded ? 'collection.list.quickEditClose' : 'collection.list.quickEditOpen'), icon: <SlidersHorizontal size={15} />, onClick: () => this.onQuickEditOpen(this.row) });
    }
    if (previewUrl) items.push({ label: AdminI18n.t('collection.list.openOnSite'), icon: <FrameworkIcons.ExternalLink size={15} />, onClick: this.openOnSite });
    if (this.access.canCreate) items.push({ label: AdminI18n.t('collection.list.duplicate'), icon: <Copy size={15} />, onClick: () => this.onNavigate(this.duplicateHref) });
    if (this.access.canUpdate && this.onArchive) {
      const archived = CollectionArchive.isArchived(this.row);
      items.push({
        label: AdminI18n.t(archived ? 'collection.list.restore' : 'collection.list.archive'),
        icon: archived ? <ArchiveRestore size={15} /> : <Archive size={15} />,
        onClick: () => this.onArchive?.(this.rowId, !archived),
      });
    }
    if (this.access.canDelete) {
      items.push({ label: AdminI18n.t('collection.list.delete'), icon: <FrameworkIcons.Trash size={15} />, variant: DropdownItemVariant.DANGER, onClick: () => this.onDelete(this.rowId) });
    }
    return items;
  }

  /** Through the site's preview link, as the record page's Preview does: a draft's plain address answers 404. */
  @bound private async openOnSite(): Promise<void> {
    try {
      await SitePreviewLauncher.openRecord(this.previewUrl);
    } catch (error: any) {
      this.context?.notify(NotificationType.ERROR, error?.message || AdminI18n.t('common.unknownError'), '');
    }
  }

  @bound private stop(event: MouseEvent): void {
    event.stopPropagation();
  }

  render(): ReactNode {
    const { row, collection, pluginSlug, resolvedSlug, slotSlug, access } = this;
    const menuItems = this.menuItems;
    return (
      // Two groups that each stay on one line: on a narrow card the plugin's actions and the built-in
      // icons wrap as wholes, instead of the last icon dropping alone or the row running off the card.
      <div className={`fc-row-actions ms-auto flex items-center justify-end gap-x-0.5 gap-y-1.5 whitespace-nowrap ${this.compact ? 'flex-wrap' : 'flex-nowrap'}`} onClick={this.stop}>
        {/* A plugin's own row actions — "Payment received" on an order — on a card as in the table: on a
            phone they are the fastest way to act on a record, and leaving them out hid them entirely. */}
        <span className="inline-flex flex-nowrap items-center gap-0.5 empty:hidden">
          <Slot name={`admin.collection.${slotSlug}.list.table.actions`} include={access.allowsPluginAction} props={{ row, collection, pluginSlug, resolvedSlug, compact: Boolean(this.compact), refresh: this.onRowChanged }} />
          <Slot name="admin.collection.list.table.actions" include={access.allowsPluginAction} props={{ row, collection, pluginSlug, resolvedSlug, compact: Boolean(this.compact), refresh: this.onRowChanged }} />
        </span>
        <span className="inline-flex flex-nowrap items-center gap-0.5">
        {this.compact ? (
          <AdminLink href={`/${pluginSlug}/${this.slug}/${row.id}`} onClick={this.stop} className={CollectionListRowActions.ICON} title={AdminI18n.t('collection.list.edit')} aria-label={AdminI18n.t('collection.list.edit')}>
            <FrameworkIcons.Edit size={16} />
          </AdminLink>
        ) : null}
        {menuItems.length ? (
          <Dropdown
            align={HorizontalAlign.RIGHT}
            items={menuItems}
            trigger={<span className={CollectionListRowActions.ICON} title={AdminI18n.t('collection.list.moreActions')} aria-label={AdminI18n.t('collection.list.moreActions')}><FrameworkIcons.More size={16} /></span>}
          />
        ) : null}
        </span>
      </div>
    );
  }
}
