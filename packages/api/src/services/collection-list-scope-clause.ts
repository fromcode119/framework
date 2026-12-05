import { CollectionListScopes, ICollection } from '@fromcode119/core';
import { Sql, type IDatabaseManager } from '@fromcode119/database';

/**
 * The records an admin list view (`admin.list.views`, opened with `?view=<key>`) holds, as one WHERE
 * clause. Nothing when the request names no view or one the collection does not declare: a view only
 * narrows a list, and the read rule still decides what the reader may see.
 */
export class CollectionListScopeClause {
  static build(db: IDatabaseManager, collection: ICollection, table: any, key: unknown): unknown {
    const view = CollectionListScopes.find(collection, key);
    if (!view) return undefined;
    const chunks: unknown[] = [];
    for (const [field, value] of Object.entries(view.only ?? {})) {
      const values = CollectionListScopes.values(value);
      chunks.push(table[field] && values.length ? db.inArray(table[field], values) : Sql.query`1 = 0`);
    }
    for (const [field, value] of Object.entries(view.except ?? {})) {
      const values = CollectionListScopes.values(value);
      if (!table[field] || !values.length) continue;
      chunks.push(db.or(db.isNull(table[field]), Sql.query`NOT (${db.inArray(table[field], values)})`));
    }
    if (chunks.length === 0) return undefined;
    return chunks.length === 1 ? chunks[0] : db.and(...(chunks as any[]));
  }
}
