import { ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { SidebarVersions } from '@/components/collection/edit/view/sidebar-versions.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** The record's versions, in the drawer. They used to be drawn at the foot of the page, which then scrolled there. */
export class EditVersionsSheet extends PureReactor {
  @prop declare isOpen: boolean;
  @prop declare onClose: () => void;
  @prop declare recordTitle?: string;
  @prop declare revisions: any[];
  @prop declare revisionsLoading: boolean;
  @prop declare activeVersionId: number | null;
  @prop declare setSelectedRevision: (revision: any) => void;
  @prop declare setFormData: (data: any) => void;
  @prop declare setActiveVersionId: (id: number | null) => void;
  @prop declare loadMoreRevisions: () => void;
  @prop declare hasMoreRevisions: boolean;
  @prop declare formData: any;
  @prop declare fields: any[];

  /** Restoring fills the record's form, which waits for its Save on the page: the drawer steps aside. */
  @bound private restore(data: any): void {
    this.setFormData(data);
    this.onClose();
  }

  render(): ReactNode {
    return (
      <EditSheet
        isOpen={this.isOpen}
        title={AdminI18n.t('collection.edit.versions')}
        subtitle={this.recordTitle}
        onClose={this.onClose}
        foot={<Button type="button" variant={ButtonVariant.OUTLINE} onClick={this.onClose}>{AdminI18n.t('common.close')}</Button>}
      >
        <SidebarVersions
          revisions={this.revisions} revisionsLoading={this.revisionsLoading} activeVersionId={this.activeVersionId}
          setSelectedRevision={this.setSelectedRevision} setFormData={this.restore} setActiveVersionId={this.setActiveVersionId}
          loadMoreRevisions={this.loadMoreRevisions} hasMoreRevisions={this.hasMoreRevisions} formData={this.formData} fields={this.fields}
        />
      </EditSheet>
    );
  }
}
