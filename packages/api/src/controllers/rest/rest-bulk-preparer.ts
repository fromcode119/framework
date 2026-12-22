import { NamingStrategy } from '@fromcode119/database';
import { CoreServices, EntityParseMode, HookEventUtils, ICollection } from '@fromcode119/core';
import { RestControllerRuntime } from '@api/controllers/rest/rest-controller-runtime';

/** The checks a single create or update makes, for a write that carries many records. */
export class RestBulkPreparer {
  constructor(private readonly runtime: RestControllerRuntime) {}

  assertCreatable(collection: ICollection, data: Record<string, unknown>): void {
    const parsed = CoreServices.getInstance().entityValueParser.parseCollectionInput(collection, data, { mode: EntityParseMode.CREATE });
    this.refuse(parsed.errors);
  }

  /** What would be written to ONE record: its values checked, and its hooks told which record it is. */
  async update(
    collection: ICollection,
    incoming: Record<string, unknown>,
    existing: Record<string, unknown>,
    req: any,
    overrideMeta: { fields: Set<string> },
  ): Promise<any> {
    await this.runtime.fieldGuard.enforceReadOnlyFieldConstraints({ collection, incomingData: incoming, existingRecord: existing, req, overrideMeta: overrideMeta as any });
    const parsed = CoreServices.getInstance().entityValueParser.parseCollectionInput(collection, incoming, {
      mode: EntityParseMode.UPDATE,
      allowSystemFields: [...overrideMeta.fields],
      storedRecord: NamingStrategy.denormalizeRecord(existing),
    });
    this.refuse(parsed.errors);
    let data = await this.runtime.callUpdateHook(collection, HookEventUtils.COLLECTION_HOOK_PHASES.BEFORE_UPDATE, parsed.data, existing);
    data = await this.runtime.callUpdateHook(collection, HookEventUtils.COLLECTION_HOOK_PHASES.BEFORE_SAVE, data, existing);
    await this.runtime.callCollectionHook(collection, HookEventUtils.COLLECTION_HOOK_PHASES.BEFORE_CHANGE, data, existing);
    this.runtime.fieldGuard.assertPermalinkNotReserved(collection, data);
    return data;
  }

  private refuse(errors: Array<{ message: string }>): void {
    if (!errors.length) return;
    throw Object.assign(new Error(errors.map((entry) => entry.message).join(', ')), { statusCode: 400, errors });
  }
}
