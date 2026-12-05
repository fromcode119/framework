/**
 * One named part of a collection's records that the admin list shows as a list of its own — records
 * that arrive by different routes and are worked on differently, which one mixed list would bury.
 *
 * The first declared view is what the list opens on; the others are reached from the line under the
 * list's title, never mixed in. `?view=<key>` names the open one, so a menu entry or a link can point at
 * it. A view only narrows the records: what the reader may see is still the read rule's to decide.
 */
export interface ICollectionListScope {
  /** In the address, `?view=<key>`. */
  readonly key: string;
  /** The list's title while this view is open, translated under `admin.collections.<c>.views.<key>.label`. */
  readonly label: string;
  /** One line under the title saying what this view holds, under `….views.<key>.description`. */
  readonly description?: string;
  /** Records whose field holds one of these values. */
  readonly only?: Readonly<Record<string, string | readonly string[]>>;
  /** Records whose field holds none of these values; a record with the field empty is kept. */
  readonly except?: Readonly<Record<string, string | readonly string[]>>;
}
