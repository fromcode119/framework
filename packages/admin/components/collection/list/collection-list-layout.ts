import { QuickEditControl } from '@/components/collection/list/quick-edit-control';
import { QuickEditField } from '@/components/collection/list/quick-edit-field';

/**
 * How one collection's records read in the list, resolved from its `admin.list` declaration.
 *
 * Every part names a field the collection declares. What it leaves out falls back to something the
 * collection already says — `useAsTitle`, its `status` select, its `defaultColumns` — never to a
 * value made up here. Names that cannot be used are collected in `refused`, so the list can say which
 * declaration it ignored and why instead of dropping it quietly.
 */
export class CollectionListLayout {
  constructor(
    readonly titleField: string,
    readonly mediaField: string,
    readonly badgeField: string,
    readonly metaFields: readonly string[],
    readonly trailingField: string,
    readonly inlineFields: readonly string[],
    readonly rowFields: readonly QuickEditField[],
    readonly refused: readonly string[],
    /**
     * Labels for the card values whose bare value means nothing on its own — a number or a yes/no, on
     * the meta line or at the card's right. "44" beside a product could be its price, its stock or its
     * number; "Price 44" cannot be misread.
     */
    readonly valueLabels: Readonly<Record<string, string>> = {},
    /**
     * `admin.list.groupBy`: a select, or a relationship to one record, whose value sorts the records
     * into sections, each under its option's or record's name, in that option's or record's order.
     */
    readonly groupField: string = '',
    /**
     * `admin.list.order`: a number field holding the operator's own order. The list shows records in
     * it and lets them be dragged into place; the numbers are written for the operator, never typed.
     */
    readonly orderField: string = '',
  ) {}

  static readonly EMPTY = new CollectionListLayout('', '', '', [], '', [], [], []);

  /** Columns that never belong on a card's meta line: they are the card's frame, not its content. */
  private static readonly FRAME = ['id', 'createdAt', 'updatedAt'];

  static from(collection: any): CollectionListLayout {
    if (!collection) return CollectionListLayout.EMPTY;
    const fields: any[] = Array.isArray(collection.fields) ? collection.fields : [];
    const fieldNamed = (name: string) => fields.find((field) => field?.name === name);
    const list = collection.admin?.list || {};
    const refused: string[] = [];
    const declared = (role: string, name: unknown): string => {
      const value = String(name || '');
      if (!value) return '';
      if (fieldNamed(value)) return value;
      refused.push(`${role} "${value}" is not a field of this collection`);
      return '';
    };

    const titleField = CollectionListLayout.resolveTitle(collection, fieldNamed);
    const defaults: string[] = Array.isArray(collection.admin?.defaultColumns) ? collection.admin.defaultColumns : [];
    const mediaField = declared('media', list.media)
      || defaults.find((name) => ['relationship', 'upload'].includes(fieldNamed(name)?.type) && fieldNamed(name)?.relationTo === 'media') || '';
    const badgeField = declared('badge', list.badge)
      || (fieldNamed('status')?.type === 'select' ? 'status' : '');
    const trailingField = declared('trailing', list.trailing);
    const frame = new Set([...CollectionListLayout.FRAME, titleField, mediaField, badgeField, trailingField]);
    const metaFields = Array.isArray(list.meta)
      ? list.meta.map((name: string) => declared('meta', name)).filter(Boolean)
      : defaults.filter((name) => fieldNamed(name) && !frame.has(name)).slice(0, 2);

    const inlineFields = CollectionListLayout.resolveInline(list.quickEdit?.inline, fieldNamed, refused);
    const rowFields = Array.isArray(list.quickEdit?.row)
      ? CollectionListLayout.resolveRow(list.quickEdit.row, fieldNamed, refused)
      : CollectionListLayout.automaticRow(fields);

    const groupField = CollectionListLayout.resolveGroup(declared('groupBy', list.groupBy), fieldNamed, refused);
    const orderField = CollectionListLayout.resolveOrder(declared('order', list.order), fieldNamed, refused);

    const valueLabels: Record<string, string> = {};
    for (const name of [...metaFields, trailingField].filter(Boolean)) {
      const field = fieldNamed(name);
      // A yes/no drawn by its own cell already says what it is ("Expired"), and the switch's name in
      // front of it would contradict it ("Active Expired").
      const speaksForItself = field?.type !== 'number' && Boolean(field?.admin?.cell);
      if (!speaksForItself && ['number', 'checkbox', 'boolean'].includes(String(field?.type))) valueLabels[name] = String(field.label || name);
    }
    return new CollectionListLayout(titleField, mediaField, badgeField, metaFields, trailingField, inlineFields, rowFields, refused, valueLabels, groupField, orderField);
  }

  /** The list is arranged by hand: records carry an order the operator sets by dragging. */
  get arranged(): boolean {
    return Boolean(this.orderField);
  }

  private static resolveGroup(name: string, fieldNamed: (name: string) => any, refused: string[]): string {
    if (!name) return '';
    const field = fieldNamed(name);
    if (field.type === 'select' && !field.hasMany) return name;
    if (field.type === 'relationship' && !field.hasMany && !Array.isArray(field.relationTo)) return name;
    refused.push(`groupBy "${name}" must be a single select or a relationship to one collection`);
    return '';
  }

  private static resolveOrder(name: string, fieldNamed: (name: string) => any, refused: string[]): string {
    if (!name) return '';
    if (fieldNamed(name).type === 'number') return name;
    refused.push(`order "${name}" must be a number field`);
    return '';
  }

  private static readonly REPORTED = new Set<string>();

  /**
   * Says once per collection which parts of its `admin.list` the list ignored. A plugin author reads
   * the console; an operator never sees a half-applied declaration presented as the whole one.
   */
  reportRefused(collectionSlug: string): void {
    if (!this.refused.length || CollectionListLayout.REPORTED.has(collectionSlug)) return;
    CollectionListLayout.REPORTED.add(collectionSlug);
    for (const reason of this.refused) console.warn(`[CollectionList] ${collectionSlug}: admin.list ${reason} — ignored.`);
  }

  isInline(fieldName: string): boolean {
    return this.inlineFields.includes(fieldName);
  }

  private static resolveTitle(collection: any, fieldNamed: (name: string) => any): string {
    const useAsTitle = String(collection.admin?.useAsTitle || '');
    if (useAsTitle && fieldNamed(useAsTitle)) return useAsTitle;
    return ['name', 'title', 'label'].find((name) => fieldNamed(name)) || '';
  }

  private static resolveInline(names: unknown, fieldNamed: (name: string) => any, refused: string[]): string[] {
    if (!Array.isArray(names)) return [];
    return names.map(String).filter((name) => {
      const reason = QuickEditControl.refusal(fieldNamed(name));
      if (reason) refused.push(`quickEdit.inline "${name}" ${reason}`);
      return !reason;
    });
  }

  private static resolveRow(entries: readonly unknown[], fieldNamed: (name: string) => any, refused: string[]): QuickEditField[] {
    const resolved: QuickEditField[] = [];
    for (const entry of entries) {
      const spec = (entry || {}) as { field?: string; control?: string; span?: number };
      const name = String(spec.field || '');
      const field = fieldNamed(name);
      const reason = QuickEditControl.refusal(field) || (spec.control ? QuickEditControl.mismatch(field, spec.control) : '');
      if (reason) {
        refused.push(`quickEdit.row "${name}" ${reason}`);
        continue;
      }
      const span = Math.min(4, Math.max(1, Math.round(Number(spec.span) || 1)));
      resolved.push(new QuickEditField(QuickEditControl.apply(field, spec.control), span));
    }
    return resolved;
  }

  /**
   * The form a collection gets when it declares no `quickEdit.row`: every field the list can edit, as
   * the list has always offered. Textareas are left out here only — a declared one is welcome.
   */
  private static automaticRow(fields: any[]): QuickEditField[] {
    return fields
      .filter((field) => field?.name && !CollectionListLayout.FRAME.includes(field.name))
      .filter((field) => !QuickEditControl.refusal(field) && field.type !== 'textarea')
      .map((field) => new QuickEditField(field, 1));
  }
}
