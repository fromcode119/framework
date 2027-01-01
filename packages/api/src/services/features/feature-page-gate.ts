import { Feature, FeatureAccess, FeatureOwnerKind, ICollection, PluginManager } from '@fromcode119/core';
import { Sql } from '@fromcode119/database';
import { QueryHelper } from '@api/services/query-helper';
import { FeaturePageOwner } from '@api/services/features/feature-page-owner';
import { SitePageContracts } from '@api/services/features/site-page-contracts';

/**
 * Pages and records as the person asking may see them: gone when they belong to a feature that is closed to
 * them, and without the blocks of features that are. Asked per visitor, after the shared resolution cache.
 */
export class FeaturePageGate {
  /** What tells which page a stored record is. */
  private static readonly IDENTITY = ['slug', 'customPermalink', 'recipe'];

  private readonly access: FeatureAccess;

  constructor(private readonly manager: PluginManager, private readonly contracts: SitePageContracts) {
    this.access = new FeatureAccess(manager as any);
  }

  /** What an address resolved to, or null when it is closed to this person. */
  async apply<T extends { type?: unknown; plugin?: unknown; doc?: any }>(path: string, resolved: T | null, user: unknown): Promise<T | null> {
    if (!resolved?.doc || !this.access.catalog.list().length) return resolved;
    const owner = await this.ownerFor(user);
    if (owner) {
      const entry = [...this.manager.registeredCollections.values()].find(({ collection, pluginSlug }) =>
        pluginSlug === resolved.plugin && (collection?.shortSlug || collection?.slug) === resolved.type);
      // A page no collection holds (a plugin's own design standing in for it) is still told by its address.
      const collection = entry?.collection ?? { slug: String(resolved.type ?? ''), fields: [] } as unknown as ICollection;
      const stored = entry ? await this.stored(entry.collection, resolved.doc) : null;
      if (owner.keepsBack(stored ?? resolved.doc, collection, String(resolved.plugin ?? ''), path)) return null;
    }
    return { ...resolved, doc: await this.withoutClosedBlocks(resolved.doc, user) };
  }

  /**
   * What a list of the collection must leave out for this person, as part of its query: the rows, the total and
   * the search then agree, and none of them tells that something was left out.
   */
  async readClause(collection: ICollection, table: any, user: unknown): Promise<unknown> {
    const owner = this.access.catalog.list().length ? await this.ownerFor(user) : null;
    if (!owner) return undefined;
    if (owner.keepsBackAll(collection, this.pluginOf(collection))) return Sql.query`1 = 0`;
    const fields = FeaturePageGate.IDENTITY.filter((field) => table[field]);
    if (!fields.length) return undefined;
    const key = collection.primaryKey || 'id';
    const rows = await (this.manager as any).db.find(table, { columns: Object.fromEntries([key, ...fields].map((field) => [field, true])) });
    const kept = rows.filter((row: any) => owner.keepsBack(row, collection, this.pluginOf(collection), null)).map((row: any) => String(row[key]));
    if (!kept.length) return undefined;
    return Sql.query`CAST(${table[key]} AS TEXT) NOT IN (${Sql.join(kept.map((id: string) => Sql.query`${id}`), Sql.query`, `)})`;
  }

  /** Whether one record, as stored, is kept back from this person. */
  async keepsBack(collection: ICollection, record: unknown, user: unknown): Promise<boolean> {
    const owner = this.access.catalog.list().length ? await this.ownerFor(user) : null;
    return owner?.keepsBack(record, collection, this.pluginOf(collection), null) ?? false;
  }

  /** Records without the blocks of the features that are closed to this person. */
  async withoutClosedBlocks<T>(docs: T, user: unknown): Promise<T> {
    if (!this.access.catalog.list().length) return docs;
    const closed = await this.access.closedBlocks(FeaturePageGate.idOf(user));
    return closed.size ? FeaturePageGate.without(docs, closed) : docs;
  }

  /** Null when no page or record belongs to a feature closed to this person: most sites, most of the time. */
  private async ownerFor(user: unknown): Promise<FeaturePageOwner | null> {
    const contracts = await this.contracts.resolve();
    const gated = contracts.filter((contract) => contract.feature);
    const open = await Promise.all(gated.map((contract) =>
      this.access.isOpen(Feature.idOf(FeatureOwnerKind.PLUGIN, contract.pluginSlug, String(contract.feature)), FeaturePageGate.idOf(user))));
    const closed = new Set(gated.filter((_contract, index) => !open[index]));
    return closed.size ? new FeaturePageOwner(contracts, closed) : null;
  }

  private async stored(collection: ICollection, doc: any): Promise<unknown> {
    const key = collection.primaryKey || 'id';
    return doc?.[key] ? (this.manager as any).db.findOne(QueryHelper.getVirtualTable(collection), { [key]: doc[key] }) : null;
  }

  private pluginOf(collection: ICollection): string {
    return this.manager.registeredCollections.get(collection.slug)?.pluginSlug ?? '';
  }

  private static idOf(user: unknown): any {
    return (user as { id?: unknown } | null | undefined)?.id;
  }

  /** `value` without the blocks of the closed types, wherever in it they are nested. */
  private static without(value: any, closed: ReadonlySet<string>): any {
    if (Array.isArray(value)) return value.filter((entry) => !closed.has(String(entry?.type ?? ''))).map((entry) => FeaturePageGate.without(entry, closed));
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, FeaturePageGate.without(entry, closed)]));
  }
}
