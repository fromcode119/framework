import { ReactNode } from 'react';
import { Reactor, prop, state, bound } from '@fromcode119/react-class-components';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { RecordSectionFields } from '@/components/collection/edit/record-section-fields';
import { FieldDisplayLabel } from '@/lib/collection/field-display-label';
import { RecordReloadContext } from '@/components/collection/edit/record-reload-context.client';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The EDITING half of a section card: the sheet, the values it was opened with, and what Cancel and
 * Save do with them. {@link RecordSectionCard} builds on it and does the reading.
 *
 * Split along the same line the console already uses for `Dropdown` over `DropdownPositioning`: the
 * card got long because it does two things, and the two barely touch — one draws values, the other
 * holds the form open over them.
 */
export abstract class RecordSectionCardEditing extends Reactor {
  @prop declare section: { key: string; title?: string; fields: any[]; slotKey?: string };
  @prop declare formData: Record<string, any>;
  /** The page's own field renderer, so a field in the sheet is the field the full form would draw. */
  @prop declare renderField: (field: any) => ReactNode;
  @prop declare handlePatch: (partial: Record<string, any>) => void;
  @prop declare handleSubmit: () => Promise<unknown>;
  @prop declare saving: boolean;
  /** The page's last save error, in words; shown in the sheet when its own save fails. */
  @prop declare saveError?: string;
  /** What the record is called, under the sheet's title. */
  @prop declare recordTitle?: string;
  /** Forgets the page's last save error, so a sheet closed with Cancel leaves no failure behind it. */
  @prop declare clearSaveError?: () => void;

  @state open = false;
  @state failed = false;
  /** Asking whether what was typed may be thrown away. */
  @state private asking = false;
  /** Whether anything (a part, a plugin) put an action in the card's ⋯; without one there is no ⋯. */
  private before: Record<string, any> = {};

  /**
   * Which ROW of a data table the sheet was opened on; null when it was opened on the section.
   *
   * A row's menu could only offer "edit this field", which put every other row of the table on screen
   * and asked for the wanted one to be found again inside.
   */
  @state protected rowKey: string | null = null;

  /** Opens the section's fields in the sheet, with the values it was opened on remembered. */
  @bound protected openSheet(rowKey?: string): void {
    this.before = RecordSectionFields.snapshot(this.section.fields, this.formData);
    this.failed = false;
    this.rowKey = typeof rowKey === 'string' && rowKey ? rowKey : null;
    this.open = true;
  }

  /** What the table's field offers for making one more of its rows, drawn in the card's tool row. */
  protected renderTableCreate(): ReactNode {
    const field = this.section.fields.find((one: any) => one?.admin?.tableCreate);
    if (!field) return null;
    return this.renderField({
      ...field,
      admin: { ...field.admin, component: field.admin.tableCreate, hideLabel: true, description: undefined },
    });
  }

  /** The field whose table offers a row of its own to edit, and the component that edits one. */
  protected get rowField(): any {
    return this.section.fields.find((field: any) => field?.admin?.tableRowComponent) ?? null;
  }

  /** What the runtime recorded, under a heading of its own name; the same in the card and in the sheet. */
  protected renderRecorded(field: any, extra = ''): ReactNode {
    const card = AdminClass.of('record-card');
    return (
      <section key={`display-${field.name}`} className={`${extra} ${card}__recorded`.trim()}>
        <h3 className={`${card}__subhead`}>{FieldDisplayLabel.of(field)}</h3>
        {this.renderField({ ...field, admin: { ...field.admin, hideLabel: true, description: undefined, readOnly: true, readOnlyOverride: 'never' } })}
      </section>
    );
  }

  /** Told when the sheet has closed, saved or not. */
  protected closed(): void {}

  /** Esc, the ✕, the ground and Cancel all close the sheet; none of them loses typed work without asking. */
  @bound private leave(): void {
    if (this.asking) return;
    if (RecordSectionFields.changed(this.before, this.formData)) this.asking = true; else this.cancel();
  }

  @bound private stay(): void { this.asking = false; }

  @bound protected cancel(): void {
    this.asking = false;
    this.handlePatch(this.before);
    if (this.failed) this.clearSaveError?.();
    this.open = false;
    this.rowKey = null;
    this.closed();
  }

  @bound private async save(): Promise<void> {
    try {
      await this.handleSubmit();
      this.open = false;
      this.rowKey = null;
      this.closed();
    } catch {
      // The page has parsed the error into its message and each field's own error; the sheet stays open
      // so they are read next to the fields that caused them.
      this.failed = true;
    }
  }

  /**
   * The page's reload, with what it brings back also taken as what the sheet was opened on: those values
   * are saved already, so Cancel must not put the old ones back over them.
   */
  private reloadKeepingSaved(reload: (() => Promise<Record<string, any>>) | null): (() => Promise<Record<string, any>>) | null {
    if (!reload) return null;
    return async () => {
      const changed = await reload();
      for (const name of Object.keys(changed)) if (name in this.before) this.before[name] = changed[name];
      return changed;
    };
  }

  /** The sheet's buttons when it has nothing to save; undefined keeps Cancel / Save. */
  protected sheetFoot(): ReactNode { return undefined; }

  /** What stands under the fields. */
  protected sheetRest(): ReactNode { return null; }

  /** On a phone a sheet over the page; on a wider screen the fields in place of the rows they edit. */
  protected renderSheet(title: string): ReactNode {
    const row = this.rowKey;
    const rowField = row ? this.rowField : null;
    return (
      <>
      <EditSheet
        isOpen={this.open}
        title={row && rowField ? row : (title || AdminI18n.t('collection.edit.editSection'))}
        subtitle={this.recordTitle}
        onClose={this.leave}
        onSave={this.save}
        saving={this.saving}
        error={this.failed ? this.saveError : ''}
        foot={this.sheetFoot()}
      >
        <RecordReloadContext.context.Consumer>{(reload) => (
        <RecordReloadContext.context.Provider value={this.reloadKeepingSaved(reload)}>
        <div className={AdminClass.of('sheet__group')}>
          <div className="fc-edit-fields"><div className="fc-edit-fields__grid">
            {row && rowField
              ? this.renderField({ ...rowField, admin: { ...rowField.admin, component: rowField.admin.tableRowComponent, hideLabel: true, description: undefined, rowKey: row } })
              : RecordSectionFields.editDrawn(this.section.fields, this.formData).map((field) => (
                RecordSectionFields.displaysOnly(field) ? this.renderRecorded(field) : this.renderField(field)
              ))}
          </div></div>
          {row && rowField ? null : this.sheetRest()}
        </div>
        </RecordReloadContext.context.Provider>
        )}</RecordReloadContext.context.Consumer>
      </EditSheet>
      <ConfirmDialog
        isOpen={this.asking}
        onClose={this.stay}
        onConfirm={this.cancel}
        title={AdminI18n.t('collection.edit.unsavedChanges')}
        description={AdminI18n.t('collection.edit.panel.leaveUnsaved')}
        confirmLabel={AdminI18n.t('collection.edit.discard')}
      />
      </>
    );
  }
}
