import { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { RecordSectionFields } from '@/components/collection/edit/record-section-fields';
import { RecordSectionCardEditing } from '@/components/collection/edit/view/record-section-card-editing.client';
import { RecordSectionNamedRows } from '@/components/collection/edit/view/record-section-named-rows.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The fields one row of "More" stands for, in the drawer. The same drawer a card's Edit opens, with the
 * same Cancel and Save; when nothing in it can be changed it only reads, and closes.
 */
export class RecordMoreSheet extends RecordSectionCardEditing {
  @prop declare onClosed: () => void;

  componentDidMount(): void {
    this.openSheet();
  }

  protected closed(): void {
    this.onClosed();
  }

  protected sheetFoot(): ReactNode {
    if (RecordSectionFields.canEdit(this.section.fields) || this.section.fields.some(RecordSectionFields.ownsItsControl)) return undefined;
    return <Button type="button" variant={ButtonVariant.OUTLINE} onClick={this.cancel}>{AdminI18n.t('common.close')}</Button>;
  }

  protected sheetRest(): ReactNode {
    return <RecordSectionNamedRows fields={RecordSectionFields.lockedBlank(this.section.fields, this.formData)} />;
  }

  render(): ReactNode {
    return this.renderSheet(String(this.section.title || ''));
  }
}
