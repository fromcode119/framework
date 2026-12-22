import { CollectionArchive } from '@fromcode119/core/client';
import { Platform } from '@fromcode119/react-class-components';
import { ExportFormat } from '@/components/collection/list/enums/export-format.enum';
import { ReactNode } from 'react';

import { Badge } from '@/components/ui/view/badge.client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';

import { CollectionListRelationshipCellValue } from '@/components/collection/list/view/relationship-cell-value.client';
import { CollectionListUtils } from '@/components/collection/list/utils';
import { RecordOperations } from '@/components/collection/list/record-operations';
import { LinkedCellValue } from '@/components/collection/list/view/linked-cell-value.client';
import { RecordCellRenderers } from '@/components/collection/list/record-cell-renderers';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FieldDisplayLabel } from '@/lib/collection/field-display-label';

export class CollectionListPageService {
  static resolveStatusField(collection: any): any {
    if (!collection) return null;
    return collection.fields.find((field: any) => field?.name === 'status' && field?.type === 'select') || null;
  }

  static resolveStatusOptions(statusField: any): { label: string; value: string }[] {
    const options = Array.isArray(statusField?.options) ? statusField.options : [];
    return options
      .map((option: any) => ({
        label: String(option?.label || option?.value || '').trim(),
        value: String(option?.value || '').trim()
      }))
      .filter((option: { value: string }) => option.value);
  }

  static buildAllColumns(collection: any): any[] {
    if (!collection) return [];
    const hiddenFieldNames = new Set(
      collection.fields
        .filter((field: any) => field?.hidden || field?.admin?.hidden)
        .map((field: any) => field.name)
    );
    const defaultCols = Array.isArray(collection.admin?.defaultColumns) ? collection.admin.defaultColumns : [];
    const fieldCols = collection.fields
      .filter((field: any) => field?.name && !hiddenFieldNames.has(field.name))
      .map((field: any) => field.name);
    const linkedCols: any[] = Array.isArray(collection.admin?.list?.linked) ? collection.admin.list.linked : [];
    const columnNames = Array.from(new Set(['id', ...defaultCols, ...fieldCols, ...linkedCols.map((column) => column.name), 'createdAt']));

    const timestamps = collection.timestamps !== undefined ? collection.timestamps : true;
    const hasWorkflow = Boolean(collection.workflow);

    return columnNames.map((columnName) => {
      const linked = linkedCols.find((column) => column.name === columnName);
      if (linked) {
        return { id: columnName, header: linked.label, sortable: false, className: undefined, accessor: (row: any) => <LinkedCellValue collection={collection} part={linked.part} row={row} /> };
      }
      const field = collection.fields.find((item: any) => item.name === columnName);
      const header = (field && (field.label || field.extendedBy === 'system') ? FieldDisplayLabel.of(field) : '') || CollectionListPageService.systemColumnHeader(columnName) || CollectionListUtils.prettifyColumnName(columnName);
      return {
        id: columnName,
        header,
        sortable: CollectionListPageService.isSortableColumn(columnName, field, { timestamps, hasWorkflow }),
        // Digits line up only when they end in the same place, so a numeric column is set to the end of
        // its cell and uses the font's tabular figures. Everything else reads from the start, where the
        // eye runs down a list.
        className: CollectionListPageService.isNumericColumn(columnName, field) ? 'text-end tabular-nums' : undefined,
        accessor: (row: any) => RecordCellRenderers.renderCellValue({ columnName, field, header, raw: row[columnName], row })
      };
    });
  }

  /**
   * Whether this column holds a quantity. Only a declared number counts — an identifier made of digits
   * is a name, not an amount, and a date is read from its start like any other text.
   */
  private static isNumericColumn(columnName: string, field: any): boolean {
    if (!field) return false;
    return String(field.type) === 'number';
  }

  /** The columns the platform adds to every collection, in the console's language rather than their field name. */
  private static systemColumnHeader(columnName: string): string {
    if (columnName === 'id') return AdminI18n.t('collection.list.columnId');
    if (columnName === 'createdAt') return AdminI18n.t('collection.list.columnCreatedAt');
    if (columnName === 'updatedAt') return AdminI18n.t('collection.list.columnUpdatedAt');
    return '';
  }

  /**
   * Whether clicking this column header actually changes the order of the returned rows.
   *
   * Every column used to be `sortable: true`, so every header rendered a sort arrow. The API's
   * `QueryHelper.buildOrderBy` looks the sort key up on the virtual table and, when it is not there,
   * SILENTLY falls back to `desc(primaryKey)` — the rows come back in id order while the arrow
   * renders as applied, and `handleSort` then PERSISTS that dead sort key to the operator's saved UI
   * preferences, so the wrong order sticks across sessions.
   *
   * `QueryHelper.getVirtualTable` gives every DECLARED field a column, and adds `createdAt`/
   * `updatedAt` when `timestamps` and `status` when `workflow`. Anything outside that set — most
   * commonly an `admin.defaultColumns` entry naming something that is not a field — cannot be
   * ordered by. A `ui` field is excluded too: it is presentational and holds no stored value, so
   * ordering by it is a no-op that still looks applied.
   */
  private static isSortableColumn(
    columnName: string,
    field: any,
    schema: { timestamps: boolean; hasWorkflow: boolean },
  ): boolean {
    if (field) return String(field.type) !== 'ui';
    if (columnName === 'id') return true;
    if (schema.timestamps && (columnName === 'createdAt' || columnName === 'updatedAt')) return true;
    return schema.hasWorkflow && columnName === 'status';
  }

  static resolveSelectFilterFields(collection: any): any[] {
    if (!collection) return [];
    return collection.fields.filter((field: any) => {
      if (!field?.name) return false;
      if (field.hidden || field.admin?.hidden) return false;
      if (field.name === 'status') return false;
      return field.type === 'select' && Array.isArray(field.options) && field.options.length > 0;
    });
  }

  static resolveVisibleColumnIds({
    allColumns,
    adminDefaultColumns,
    persistedColumns
  }: {
    allColumns: any[];
    adminDefaultColumns?: string[];
    persistedColumns: string[];
  }): string[] {
    const availableIds = new Set(allColumns.map((column) => column.id));
    let defaults = adminDefaultColumns;

    if (!Array.isArray(defaults) || !defaults.length) {
      // What a person reads to find the row they want: its name and its state. Not the generated number
      // (NN/g: the first column is a readable identifier, not a "mystery meat" id) and not the date it
      // was created, which almost no list is looked up by. Both stay one click away under "Columns".
      const semanticDefaults = ['title', 'name', 'label', 'slug', 'status'].filter((id) => availableIds.has(id));
      defaults = semanticDefaults.length ? semanticDefaults : allColumns.slice(0, 4).map((column) => column.id);
    } else {
      // The collection's own columns, as declared: the record's number is a column like any other, so a
      // collection whose title already identifies the record (an order number) does not get it twice.
      // Exactly the columns the collection declared. "Created" used to be appended to every list that
      // did not ask for it, which is a column nobody chose on every screen of the console.
      defaults = defaults.filter((id) => availableIds.has(id));
    }

    const uniqueDefaults = Array.from(new Set(defaults));
    const validPersistedColumns = persistedColumns.filter((id) => availableIds.has(id));
    // The operator's own column choice is kept as made, including a hidden number.
    const next = validPersistedColumns.length ? validPersistedColumns : uniqueDefaults;

    return next.length ? next : allColumns.slice(0, 4).map((column) => column.id);
  }

  static buildFetchQuery({
    targetPage,
    pageSize,
    search,
    sort,
    statusFilter,
    fieldFilters,
    showArchived = false
  }: {
    targetPage: number;
    pageSize: number;
    search: string;
    sort: string;
    statusFilter: string;
    fieldFilters: Record<string, string>;
    showArchived?: boolean;
  }): URLSearchParams {
    const queryParams = new URLSearchParams();
    queryParams.append('page', String(targetPage));
    queryParams.append('limit', String(pageSize));
    if (search) queryParams.append('search', search);
    if (sort) queryParams.append('sort', sort);
    if (statusFilter !== 'all') queryParams.append('status', statusFilter);
    Object.entries(fieldFilters).forEach(([key, value]) => {
      if (value && value !== 'all') queryParams.append(key, value);
    });
    if (showArchived) queryParams.append(CollectionArchive.QUERY_PARAM, CollectionArchive.QUERY_ONLY);
    return queryParams;
  }

}
