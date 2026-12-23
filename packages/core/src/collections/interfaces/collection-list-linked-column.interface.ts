/**
 * A list column whose value is another record: the invoice of each order in the list. The collection names
 * the part (`admin.recordLinks` states the keys it is found by); whoever holds such records answers.
 */
export interface ICollectionListLinkedColumn {
  /** The column's own name, used in `defaultColumns`; not the name of a field. */
  readonly name: string;
  readonly label: string;
  /** The part of the record the linked records belong to, as in `admin.recordLinks.parts`. */
  readonly part: string;
}
