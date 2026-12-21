/**
 * Rows that share a value a per-site UNIQUE rule forbids sharing, while none of them has an owner yet.
 *
 * `(sku, tenant_id)` is enforced only once `tenant_id` holds a value: with no sites every row's owner is
 * NULL, NULLs never equal each other, and two rows with one SKU are accepted. Giving them all the same
 * owner turns the rule on at once and the second row is refused — which is why such rows are found and
 * named BEFORE anything is stamped.
 */
export interface ITenantUniqueCollision {
  /** The constraint or index that would refuse them. */
  key: string;
  /** Its columns, the ownership column left out. */
  columns: string[];
  /** The shared value of those columns, one entry per column, as text. */
  values: string[];
  /** The `id` of each row that shares it, where the table has one. */
  ids: string[];
}
