import { AuthManager } from '@fromcode119/auth';
import { HookManager, Logger } from '@fromcode119/core';
import { ICollection, HookEventUtils, SiteContentRevision } from '@fromcode119/core';
import { CollectionHookPhase } from '@fromcode119/core';
import { IDatabaseManager, NamingStrategy } from '@fromcode119/database';
import { FeaturePageGate } from '@api/services/features/feature-page-gate';
import { ActivityService } from '@api/services/activity-service';
import { CollectionAccessPolicyService } from '@api/services/collection-access-policy-service';
import { DataProcessorService } from '@api/services/data-processor-service';
import { LocalizationService } from '@api/services/localization-service';
import { SuggestionService } from '@api/services/suggestion-service';
import { VersioningService } from '@api/services/versioning-service';
import { CollectionFieldGuard } from '@api/controllers/collection-field-guard';

export class RestControllerRuntime {
  readonly logger = new Logger({ namespace: 'REST' });
  readonly activityService: ActivityService;
  readonly versioningService: VersioningService;
  readonly suggestionService: SuggestionService;
  readonly localization: LocalizationService;
  readonly processor: DataProcessorService;
  readonly fieldGuard: CollectionFieldGuard;
  readonly accessPolicy: CollectionAccessPolicyService;
  /** Holds back what belongs to a feature closed to the reader. Set by the server, which knows the site's pages. */
  featureGate?: FeaturePageGate;

  constructor(
    readonly db: IDatabaseManager,
    auth?: AuthManager,
    private readonly onSettingsUpdate?: (key: string, value: any) => void | Promise<void>,
    private readonly hooks?: HookManager
  ) {
    this.activityService = new ActivityService(db);
    this.versioningService = new VersioningService(db);
    this.suggestionService = new SuggestionService(db);
    this.localization = new LocalizationService(db);
    this.processor = new DataProcessorService(auth, this.localization);
    this.fieldGuard = new CollectionFieldGuard(this.db, auth);
    this.accessPolicy = new CollectionAccessPolicyService();
  }

  /**
   * Phases that report a STORED row. That row comes from the raw manager in physical snake_case
   * (`order_number`), so listeners — which receive every other row camelCased by `context.db` — read
   * `orderNumber`, got `undefined`, and fell back silently: a cancelled order's restock was logged
   * against its id, a manual stock edit was never audited.
   */
  private static readonly STORED_ROW_PHASES: ReadonlySet<CollectionHookPhase> = new Set([
    CollectionHookPhase.AFTER_CREATE,
    CollectionHookPhase.AFTER_UPDATE,
    CollectionHookPhase.AFTER_SAVE,
    CollectionHookPhase.BEFORE_CHANGE,
    CollectionHookPhase.BEFORE_DELETE,
    CollectionHookPhase.AFTER_DELETE,
  ]);

  /**
   * Runs a hook that may rewrite an UPDATE. An update carries only the fields it changes, so the
   * listener is also handed the record's `id` and the stored row as `_previousData`; without them it
   * cannot tell an edit from a new record, and reads every field it was not sent as empty. Both are
   * taken off again, so only what was sent or what the listener changed is written.
   */
  async callUpdateHook(collection: ICollection, phase: CollectionHookPhase, data: any, existing: any): Promise<any> {
    const stored: Record<string, unknown> = NamingStrategy.denormalizeRecord(existing);
    const result: any = await this.callCollectionHook(collection, phase, { id: stored.id, ...data, _previousData: stored });
    if (!result || typeof result !== 'object') return result;
    const { _previousData: _stored, ...written } = result;
    if (!('id' in data)) delete written.id;
    return written;
  }

  /**
   * Runs a collection hook. For a stored-row phase listeners receive the row with canonical camelCase
   * names and, on an update, `_previousData` — the row as it was before this write — which hooks
   * need to act on a TRANSITION (a status moving to cancelled, a quantity changing) rather than on
   * every save. Nothing supplied it before, so every such hook either never fired or fired on every
   * save. Those phases are notifications: the caller keeps its own row for the response and snapshot.
   */
  async callCollectionHook<T>(collection: ICollection, phase: CollectionHookPhase, payload: T, previous?: unknown): Promise<T> {
    if (!this.hooks) {
      return payload;
    }
    // Identity comes from HookEventUtils, not from `collection.slug` — see collectionIdentity() for
    // why the declared slug is canonical and what silently broke while this used the physical one.
    // A collection that provides an entity (`entity: 'order'`) is heard under that name too, so a
    // listener can follow "the order" without naming the plugin that owns it.
    const events = [HookEventUtils.collectionEvent(collection, phase)];
    if (collection.entity) events.push(HookEventUtils.entityEvent(collection.entity, phase));
    if (!RestControllerRuntime.STORED_ROW_PHASES.has(phase)) {
      let current = payload;
      for (const event of events) current = await this.hooks.call(event, current) as T;
      return current;
    }
    const view: Record<string, unknown> = { ...NamingStrategy.denormalizeRecord(payload) };
    if (previous) view._previousData = NamingStrategy.denormalizeRecord(previous);
    for (const event of events) await this.hooks.call(event, view);
    return payload;
  }

  /**
   * A written row as the API returns it: canonical camelCase names, like every read. A write goes to
   * the physical table by NAME, so it comes back in snake_case; the response step copies fields by
   * their camelCase name and so dropped every multi-word field. The admin then kept its stale values
   * after a save — a value a hook had just filled (a mirrored order number) never reached the form, and
   * the next save was refused as a change to a read-only field.
   */
  outgoingRow<T>(row: T): T {
    return NamingStrategy.denormalizeRecord(row) as T;
  }

  resolveWriteTarget(collection: ICollection): string {
    return collection.tableName || collection.slug;
  }

  resolveRecordIdentifier(collection: ICollection, item: any): any {
    const primaryKey = collection.primaryKey || 'id';
    return item?.[primaryKey];
  }

  parseRecordIdentifier(collection: ICollection, id: string): any {
    const primaryKey = collection.primaryKey || 'id';
    return primaryKey === 'id' ? parseInt(id, 10) : id;
  }

  requireRecordIdentifier(collection: ICollection, id: string): any {
    const primaryKey = collection.primaryKey || 'id';
    const parsedId = this.parseRecordIdentifier(collection, id);
    if (primaryKey === 'id') {
      if (Number.isFinite(parsedId)) {
        return parsedId;
      }
    } else if (typeof parsedId === 'string' && parsedId.trim()) {
      return parsedId.trim();
    }

    const error = new Error(`Invalid ${primaryKey} identifier`);
    (error as any).statusCode = 400;
    throw error;
  }

  async insertCollectionRecord(collection: ICollection, table: any, data: any): Promise<any> {
    const primaryKey = collection.primaryKey;
    if (!primaryKey || primaryKey === 'id' || data[primaryKey] === undefined) {
      return this.db.insert(this.resolveWriteTarget(collection), data);
    }

    return this.db.upsert(table, data, {
      target: primaryKey,
      set: Object.fromEntries(Object.entries(data).filter(([key]) => key !== primaryKey)),
    });
  }

  emitCollectionEvent(collection: ICollection, action: string, payload: any): void {
    // Every collection write through the admin passes here, inside the request that made it: the
    // site's rendered pages may now be stale. Called directly rather than from a hook listener, so it
    // runs in the request's own site scope whatever the hook adapter does with the event.
    // A collection declared `affectsPages: false` (a log, a visitor's cart) is built into no page.
    if (collection.affectsPages !== false) SiteContentRevision.bumpCurrentSite();
    if (this.hooks) {
      // Hand-built from `collection.slug` this carried the same physical-vs-declared mismatch as
      // callCollectionHook. One identity rule, one place that knows the event format. `action` here is
      // a past-tense notification (`saved`, `deleted`), NOT a lifecycle phase — hence the separate
      // builder, which does not coerce it through CollectionHookPhase.
      this.hooks.emit(HookEventUtils.collectionNotification(collection, action), payload);
    }
    if (this.onSettingsUpdate && collection.slug === 'settings' && action === 'saved' && payload?.key) {
      // The callback was TYPED `=> void` while the function actually supplied is async and writes to
      // Redis — so the type checker could not see the floating promise, and a cache write failure on
      // any settings save became an unobserved rejection. emitCollectionEvent is synchronous by
      // contract, so the promise is observed here rather than awaited.
      Promise.resolve(this.onSettingsUpdate(String(payload.key), payload.value)).catch((error: unknown) =>
        console.error(`[RestControllerRuntime] Settings update side effect failed for "${String(payload.key)}":`, error)
      );
    }
  }
}
