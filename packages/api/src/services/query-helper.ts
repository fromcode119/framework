import { FieldType, ICollection } from '@fromcode119/core';
import { DynamicSchema, IDatabaseManager, NamingStrategy, Sql } from '@fromcode119/database';
import { RelationshipIdSpellings } from '@api/services/relationship-id-spellings';
import { SystemMetaCollectionGuard } from '@api/services/system-meta-collection-guard';
import { CollectionReadRedaction } from '@api/services/collection-read-redaction';

export class QueryHelper {
  private static virtualTables: Map<string, { shape: string; table: any }> = new Map();
  private static readonly searchableFieldTypes = new Set(['text', 'textarea', 'select', 'number']);

  /**
   * Generates or retrieves a declared table object for a given collection definition.
   *
   * Cached by the definition's SHAPE, not its slug alone. Keyed by slug, the first shape a collection
   * was read with was served for the life of the process: a plugin updated in place adds a field and
   * syncs its column, and every REST read and write of that collection went on building its SQL from
   * the old field list until the api restarted.
   */
  public static getVirtualTable(collection: ICollection) {
    const shape = QueryHelper.shapeOf(collection);
    const cached = this.virtualTables.get(collection.slug);
    if (cached && cached.shape === shape) return cached.table;

    const useTimestamps = collection.timestamps !== undefined ? collection.timestamps : true;
    const hasWorkflow = !!collection.workflow;

    const table = DynamicSchema.createDynamicTable({
      slug: collection.tableName || collection.slug,
      // The dynamic-schema layer types `type` as a plain string — flatten the FieldType member here.
      fields: collection.fields.map(f => ({
        name: f.name,
        type: String(f.type)
      })),
      primaryKey: collection.primaryKey || 'id',
      timestamps: useTimestamps,
      workflow: hasWorkflow
    });

    this.virtualTables.set(collection.slug, { shape, table });
    return table;
  }

  /** Everything `getVirtualTable` builds the table from. */
  private static shapeOf(collection: ICollection): string {
    return JSON.stringify([
      collection.tableName || collection.slug,
      collection.primaryKey || 'id',
      collection.timestamps,
      !!collection.workflow,
      collection.fields.map((field) => `${field.name}:${String(field.type)}`),
    ]);
  }

  public static buildWhereClause(
    db: IDatabaseManager,
    collection: ICollection,
    table: any,
    filters: any,
    search?: string,
    relationshipMatches?: Record<string, any[]>,
    // A restriction the caller resolved asynchronously and that no filter may widen — the account
    // scope of `users` (UserCollectionScopeGuard). ANDed like every other chunk.
    scopeClause?: unknown,
    // A reader who does not read the whole collection: the fields it may not see are no part of a
    // search, and a field held back while a sibling is set is matched only where it is not.
    partialReader = false,
  ) {
    const whereChunks: any[] = [];
    if (scopeClause) {
      whereChunks.push(scopeClause);
    }

    // Non-negotiable first: reads of the framework's system meta table are restricted to the declared,
    // operator-visible settings, so the generic collection API cannot serve what the settings endpoint
    // redacts. See SystemMetaCollectionGuard.
    const systemMetaClause = SystemMetaCollectionGuard.buildReadClause(collection);
    if (systemMetaClause) {
      whereChunks.push(systemMetaClause);
    }

    // Handle Search across top-level scalar fields that users expect in the admin table.
    const normalizedSearch = QueryHelper.normalizeSearch(search);
    if (normalizedSearch) {
      const shape = partialReader ? CollectionReadRedaction.shapeOf(collection) : null;
      const searchClauses = collection.fields
        .filter((field) => QueryHelper.isSearched(field) && table[field.name])
        .filter((field) => !shape?.staffOnly.includes(field.name))
        .map((field) => {
          const clause = QueryHelper.buildSearchClause(db, table[field.name], normalizedSearch);
          const heldWhen = shape?.withheld.find((entry) => entry.field === field.name)?.when ?? [];
          return heldWhen.length === 0 ? clause : db.and(clause, ...heldWhen.map((name) => QueryHelper.buildUnsetClause(table[name])));
        });
      // Match relationship fields by their related record's name: `field IN (matchedRelatedIds)`,
      // resolved upstream so the list search also covers related records (e.g. inventory by product).
      // The relationship column is jsonb, and the id inside it may be written as a number (5), as a
      // string ("5") or as a float-ish string ("5.0"), so neither the typed `in` nor one fixed cast
      // matches them all. CAST(jsonb AS REAL) does not merely miss: Postgres REFUSES it with
      // "cannot cast jsonb string to type real", and the whole list then answered with that error
      // instead of records — which is what searching the CMS pages list did.
      // So: never cast the column to a number. Compare it as text against every spelling the id can
      // have, including the quoted form a jsonb string casts to.
      if (relationshipMatches) {
        for (const [fieldName, ids] of Object.entries(relationshipMatches)) {
          if (!Array.isArray(ids) || ids.length === 0) continue;
          searchClauses.push(QueryHelper.relationshipIn(Sql.identifier(NamingStrategy.toSnakeCase(fieldName)), ids));
        }
      }
      if (searchClauses.length > 0) {
        whereChunks.push(db.or(...searchClauses));
      }
    }

    // Handle Filters
    const relationships = new Set(collection.fields
      .filter((field) => FieldType.resolve(field.type).value === 'relationship')
      .map((field) => field.name));
    Object.entries(filters).forEach(([key, value]) => {
      const column = table[key];
      if (column && relationships.has(key)) {
         // `?authorId=3` on a relationship: the jsonb column holds 3 or "3", never the text '3' an
         // equality compares it with, so a plain `eq` matched no row at all.
         whereChunks.push(QueryHelper.relationshipIn(column, [value]));
      } else if (column) {
         whereChunks.push(db.eq(column, value));
      } else if (key === 'created_at' && table['createdAt']) {
         whereChunks.push(db.eq(table['createdAt'], value));
      } else if (key === 'updated_at' && table['updatedAt']) {
         whereChunks.push(db.eq(table['updatedAt'], value));
      }
    });

    return whereChunks.length > 0 ? db.and(...whereChunks) : undefined;
  }

  /**
   * A jsonb relationship column holding one of these ids. Never cast to a number: Postgres refuses
   * `CAST(jsonb AS REAL)` on a string id. Compared as text against every spelling the id can have.
   */
  private static relationshipIn(column: any, ids: unknown[]) {
    const list = Sql.join(RelationshipIdSpellings.of(ids).map((value) => Sql.query`${value}`), Sql.query`, `);
    return Sql.query`CAST(${column} AS TEXT) IN (${list})`;
  }

  /** Text, number and select fields always; a `json` field only when it says `admin.searchable`. */
  private static isSearched(field: any): boolean {
    const type = FieldType.resolve(field.type).value;
    return QueryHelper.searchableFieldTypes.has(type) || (type === 'json' && field.admin?.searchable === true);
  }

  private static buildSearchClause(db: IDatabaseManager, column: any, search: string) {
    // Lower BOTH the column and the term inside SQL. Previously the term was lower-cased in JS
    // (String.toLowerCase folds Unicode incl. Cyrillic) but the column used SQLite LOWER() (ASCII
    // only) — so a Cyrillic term like "Вселенска" became "вселенска" and never matched the unfolded
    // column. Lowering symmetrically in SQL keeps ASCII case-insensitive and makes Cyrillic match by
    // the (un-folded) same case, instead of never matching.
    return Sql.query`LOWER(CAST(${column} AS TEXT)) LIKE LOWER(${`%${search}%`})`;
  }

  /** `CollectionReadRedaction.holdsValue` in SQL: the sibling holds nothing a reader is kept out by. */
  private static buildUnsetClause(column: any) {
    if (!column) return Sql.query`1 = 1`;
    return Sql.query`(${column} IS NULL OR CAST(${column} AS TEXT) IN ('', '[]', '{}', 'null', 'false'))`;
  }

  private static normalizeSearch(search?: string): string {
    // Trim only — do NOT JS-lower-case here, or Cyrillic terms get folded while the SQLite-side
    // column does not, reintroducing the asymmetric mismatch. Case-folding happens in SQL (above).
    return String(search || '').trim();
  }

  public static buildOrderBy(db: IDatabaseManager, collection: ICollection, table: any, sort?: string) {
    const pk = collection.primaryKey || 'id';
    let orderBy: any[] = [table[pk] ? db.desc(table[pk]) : db.desc(Sql.query`1`)]; 
    
    if (sort) {
      const isDesc = sort.startsWith('-');
      const fieldName = isDesc ? sort.substring(1) : sort;
      if (table[fieldName]) {
        orderBy = [isDesc ? db.desc(table[fieldName]) : Sql.query`${table[fieldName]} asc`];
      }
    }
    return orderBy;
  }
}
