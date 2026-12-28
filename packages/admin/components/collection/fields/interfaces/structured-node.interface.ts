import { StructuredNodeKind } from '@/components/collection/fields/enums/structured-node-kind.enum';
import { IStructuredEntry } from '@/components/collection/fields/interfaces/structured-entry.interface';

/**
 * A normalised node in the row tree `StructuredReadOnlyFieldService` builds out of an arbitrary
 * JSON value. `object`/`array`/`array-table` are container kinds (rendered as collapsible groups
 * or a table); `scalar` and `empty` render inline.
 */
export interface IStructuredNode {
  kind: StructuredNodeKind;
  /** Set only when `kind === StructuredNodeKind.SCALAR`. */
  scalarValue?: unknown;
  /**
   * Set when `kind === StructuredNodeKind.OBJECT` — and on a SCALAR that an object was folded into for a
   * table cell, which keeps the entries it was made of so the cell can draw them as chips.
   */
  entries?: IStructuredEntry[];
  /** Set when `kind === StructuredNodeKind.ARRAY` or `'array-table'` — every item, in order. */
  items?: IStructuredNode[];
  /** Set only when `kind === StructuredNodeKind.ARRAY_TABLE` — the union of keys across the array's objects. */
  tableColumns?: string[];
  /** Set only when `kind === StructuredNodeKind.ARRAY_TABLE` — one row per array item, keyed by column. */
  tableRows?: Record<string, IStructuredNode>[];
  /**
   * Set when a column was split into one column per key: the new column's name mapped to the key it
   * came from, so a field that asked for `options` still gets the columns `options` became.
   */
  tableColumnOrigins?: Record<string, string>;
  /** Set only for an ARRAY_TABLE — the columns no row fills. */
  tableEmptyColumns?: string[];
  /** The columns whose values are pictures, worked out from the values themselves. */
  tableMediaColumns?: string[];
  /** Columns whose value is read as a tag rather than as text. */
  tableBadgeColumns?: string[];
  /** The registered component that draws a column's values, by column. */
  tableCellComponents?: Record<string, string>;
  /** Set on a SCALAR that says what an empty cell MEANS: words, not a value for a cell component to format. */
  standsForEmpty?: boolean;
}
