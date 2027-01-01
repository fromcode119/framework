import { CoercionUtils, ICollection, IResolvedPluginDefaultPageContract } from '@fromcode119/core';
import { ResolutionContractPathService } from '@api/services/helpers/resolution-contract-path-service';

/**
 * Which default-page contract a document belongs to, told from the DOCUMENT as well as from the path asked for:
 * the same page also answers at its bare slug, at its own permalink and in a plain read of its collection.
 */
export class FeaturePageOwner {
  /** `closed`: those of `contracts` whose feature is closed to the person asking. */
  constructor(
    private readonly contracts: readonly IResolvedPluginDefaultPageContract[],
    private readonly closed: ReadonlySet<IResolvedPluginDefaultPageContract>,
  ) {}

  /**
   * Whether a closed feature keeps `doc` back. `doc` is the record AS STORED: one already put into the visitor's
   * language no longer carries the slugs of the others. `path` is the address asked for, when there was one.
   */
  keepsBack(doc: any, collection: ICollection, pluginSlug: string, path: string | null): boolean {
    return [...this.closed].some((contract) => this.owns(contract, doc, collection, pluginSlug, path));
  }

  /** Whether every record of the collection is kept back, whatever it holds. */
  keepsBackAll(collection: ICollection, pluginSlug: string): boolean {
    return this.keepsBack(null, collection, pluginSlug, null);
  }

  private owns(contract: IResolvedPluginDefaultPageContract, doc: any, collection: ICollection, pluginSlug: string, path: string | null): boolean {
    if (path !== null && FeaturePageOwner.answers(contract, path)) return true;
    if (contract.effectiveRecipe && doc?.recipe === contract.effectiveRecipe) return true;
    const records = String(contract.recordCollection ?? '').trim();
    if (!records) return (collection.shortSlug || collection.slug) === 'pages' && FeaturePageOwner.isItsPage(contract, doc);
    return FeaturePageOwner.holds(contract, records, collection, pluginSlug) && !this.contracts.some((other) => !this.closed.has(other)
      && FeaturePageOwner.holds(other, records, collection, pluginSlug) && (path === null || FeaturePageOwner.answers(other, path)));
  }

  private static answers(contract: IResolvedPluginDefaultPageContract, path: string): boolean {
    return ResolutionContractPathService.findMatchingPattern(contract, path) !== null;
  }

  private static holds(contract: IResolvedPluginDefaultPageContract, records: string, collection: ICollection, pluginSlug: string): boolean {
    return contract.pluginSlug === pluginSlug && String(contract.recordCollection ?? '').trim() === records && [collection.shortSlug, collection.slug].includes(records);
  }

  private static isItsPage(contract: IResolvedPluginDefaultPageContract, doc: any): boolean {
    const slug = ResolutionContractPathService.lastOwnSegment(contract.effectiveSlug);
    return FeaturePageOwner.texts(doc?.slug).some((text) => text.replace(/^\/+|\/+$/g, '') === slug || (text.includes('/') && FeaturePageOwner.answers(contract, text)))
      || FeaturePageOwner.texts(doc?.customPermalink).some((text) => FeaturePageOwner.answers(contract, text));
  }

  /** A field's words, in every language it holds them in; a stored language map may still be its text. */
  private static texts(value: unknown): string[] {
    const held = String(value ?? '').trim().startsWith('{') ? CoercionUtils.parseJson<unknown>(value, value) : value;
    return (Object(held) === held ? Object.values(held as object) : [held]).map((one) => String(one ?? '').trim()).filter(Boolean);
  }
}
