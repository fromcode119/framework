import { PluginEntityRecordsRegistryService } from '@core/services/entity-records/plugin-entity-records-registry-service';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { RequestContextUtils } from '@core/context/request-context';
import { IEntityRecordGroup } from '@core/services/entity-records/interfaces/entity-record-group.interface';
import { IEntityRecordAction } from '@core/services/entity-records/interfaces/entity-record-action.interface';
import { IEntityRecordItem } from '@core/services/entity-records/interfaces/entity-record-item.interface';
import { IEntityRecordRef } from '@core/services/entity-records/interfaces/entity-record-ref.interface';
import { IEntityRecordsResult } from '@core/services/entity-records/interfaces/entity-records-result.interface';
import { IEntityRecordSubject } from '@core/services/entity-records/interfaces/entity-record-subject.interface';

/**
 * Runs the registered entity-record providers a reference is ALLOWED to reach, and aggregates their
 * results into one grouped timeline: what the record belongs to first, the rest newest first.
 *
 * Two kinds of question, and they are kept strictly apart:
 *
 * - a PERSON ref reaches providers that declared no `matchKeys` ("what does this person have?");
 * - a SUBJECT ref reaches providers that declared a `matchKey` the subject actually offers ("what
 *   relates to THIS record?").
 *
 * Never both. An order subject carries the customer's email, so letting person providers see it would
 * put that customer's entire invoice history on one order — right-looking, completely wrong.
 *
 * A subject may know the matter it belongs to by one key only. A linked record that states others
 * (`keys`) lends them, once: the providers they reach are asked too, and nothing is followed further.
 *
 * A provider that throws is isolated: its error is collected and the others still return — one
 * misbehaving plugin can never break the view.
 */
export class EntityRecordsResolutionService {
  constructor(private readonly registry: PluginEntityRecordsRegistryService) {}

  /** `part`: only what belongs there is wanted (a list's column), so providers of other parts are not asked. */
  async resolve(ref: IEntityRecordRef, part = ''): Promise<IEntityRecordsResult> {
    const safeRef = this.normalizeRef(ref);
    const providers = this.selectProviders(safeRef).filter((provider) => EntityRecordsResolutionService.mayHold(provider.part, part));
    const items: IEntityRecordItem[] = [];
    const usedProviders: string[] = [];
    const errors: IEntityRecordsResult['errors'] = [];

    const ask = (asked: typeof providers, askedRef: IEntityRecordRef) => Promise.all(
      asked.map(async (provider) => {
        try {
          // Only a subject has actions: "what can be started from this record" has no meaning for a person's timeline.
          const [result, offered] = await Promise.all([provider.resolve(askedRef), askedRef.subject && provider.actions ? provider.actions(askedRef) : []]);
          return { provider, result: Array.isArray(result) ? result : [], offered: Array.isArray(offered) ? offered : [] };
        } catch (error: any) {
          errors.push({
            provider: provider.canonicalKey,
            message: String(error?.message || error || 'provider failed'),
            part: String(provider.part || '').trim() || undefined,
          });
          return { provider, result: [] as IEntityRecordItem[], offered: [] as IEntityRecordAction[] };
        }
      }),
    );
    const settled = await ask(providers, safeRef);
    const wider = part ? null : EntityRecordsResolutionService.widened(safeRef, settled.flatMap(({ result }) => result));
    if (wider) {
      const further = this.selectProviders(wider).filter((provider) => !providers.includes(provider));
      settled.push(...await ask(further, wider));
      providers.push(...further);
    }

    const actions: IEntityRecordAction[] = [];
    for (const { provider, result, offered } of settled) {
      for (const raw of offered) {
        const action = this.normalizeAction(raw, provider.canonicalKey, provider.part);
        if (action) actions.push(action);
      }
      if (!result.length) continue;
      usedProviders.push(provider.canonicalKey);
      for (const raw of result) {
        const item = this.normalizeItem(raw, provider.label, provider.part);
        if (item && (!part || item.part === part) && !EntityRecordsResolutionService.isSubject(item, safeRef.subject)) items.push(item);
      }
    }

    // A record that lends its keys is the matter all of these belong to (the order behind an invoice): it leads.
    items.sort((a, b) => Number(Boolean(b.keys)) - Number(Boolean(a.keys)) || this.byDateDesc(a, b));

    return {
      ref: safeRef,
      items,
      groups: this.groupItems(items),
      actions,
      providers: usedProviders,
      parts: [...new Set(providers.map((provider) => String(provider.part || '')).filter(Boolean))],
      errors,
    };
  }

  /**
   * Whether an item is the very record that asks. A refund knows its order, and the order's refunds include
   * it: listed among its own linked records it is a link to the page already open.
   */
  private static isSubject(item: IEntityRecordItem, subject: IEntityRecordSubject | null | undefined): boolean {
    if (!subject) return false;
    const kind = (raw: string) => raw.replace(/_/g, '-');
    const isSameKind = `:${kind(subject.kind)}`.endsWith(`:${kind(item.kind)}`);
    return isSameKind && String(item.href ?? '').split('?')[0].split('/').pop() === subject.id;
  }

  /** A provider of `payment` may hold `payment.invoice`: an item may name a narrower part than its provider. */
  private static mayHold(providerPart: string | undefined, part: string): boolean {
    const own = String(providerPart || '');
    return !part || part === own || part.startsWith(`${own}.`);
  }

  /**
   * The subject with the keys its linked records lend it; null when they add none. What the subject states
   * itself is never replaced, and a key two records disagree on is dropped: it is not this subject's.
   */
  private static widened(ref: IEntityRecordRef, items: IEntityRecordItem[]): IEntityRecordRef | null {
    if (!ref.subject) return null;
    const lent = new Map<string, Set<string>>();
    for (const [name, value] of items.flatMap((item) => Object.entries(item?.keys ?? {}))) {
      const clean = String(value ?? '').trim();
      if (clean && !ref.subject.keys[name]) lent.set(name, (lent.get(name) ?? new Set()).add(clean));
    }
    const agreed = [...lent].filter(([, values]) => values.size === 1).map(([name, values]) => [name, [...values][0]]);
    if (!agreed.length) return null;
    return { ...ref, subject: { ...ref.subject, keys: { ...ref.subject.keys, ...Object.fromEntries(agreed) } } };
  }

  private normalizeRef(ref: IEntityRecordRef): IEntityRecordRef {
    const subject = this.normalizeSubject(ref?.subject);
    // A subject ref carries NO person fields. They would only be there to be matched on, and matching
    // them is exactly the leak this split exists to prevent.
    if (subject) return { personId: null, userId: null, email: null, subject };
    return {
      personId: ref?.personId ?? null,
      userId: ref?.userId ?? null,
      email: ref?.email ? String(ref.email).trim().toLowerCase() : null,
      subject: null,
    };
  }

  /** Keys with an empty value are dropped: a provider matching on one would answer for everything. */
  private normalizeSubject(value: unknown): IEntityRecordSubject | null {
    const raw = value as IEntityRecordSubject | null | undefined;
    const kind = String(raw?.kind ?? '').trim();
    const id = String(raw?.id ?? '').trim();
    if (!kind || !id) return null;
    const keys: Record<string, string> = {};
    for (const [name, keyValue] of Object.entries(raw?.keys ?? {})) {
      const cleanName = String(name ?? '').trim();
      const cleanValue = String(keyValue ?? '').trim();
      if (cleanName && cleanValue) keys[cleanName] = cleanValue;
    }
    return { kind, id, keys };
  }

  /**
   * Which providers this ref may reach. Key NAMES are compared; the framework never reads a value and
   * never interprets what a key or a subject kind means.
   */
  private selectProviders(ref: IEntityRecordRef) {
    const subject = ref.subject;
    const running = this.registry.list().filter((provider) => this.runsHere(provider.pluginSlug));
    if (!subject) return running.filter((provider) => !provider.matchKeys?.length);
    const offered = Object.keys(subject.keys);
    if (!offered.length) return [];
    return running.filter((provider) => (provider.matchKeys ?? []).some((key) => offered.includes(key)));
  }

  /**
   * A provider registers once for the whole installation, but a site sees only the plugins it runs.
   * Without this a site that never enabled a plugin still got that plugin's answer on its records —
   * including an offer to start something on a screen the site does not have. Asked outside any site
   * (a background job, a platform operator) nothing is narrowed: there is no site to narrow to.
   */
  private runsHere(pluginSlug: string): boolean {
    if (!RequestContextUtils.getTenantId()) return true;
    return PluginTenantAccess.isEnabledForCurrentTenant(pluginSlug);
  }

  private normalizeItem(raw: IEntityRecordItem, fallbackGroup: string, providerPart?: string): IEntityRecordItem | null {
    const id = String(raw?.id ?? '').trim();
    const title = String(raw?.title ?? '').trim();
    if (!id || !title) return null;
    return {
      ...raw,
      id,
      title,
      group: String(raw?.group || fallbackGroup || 'Other').trim(),
      kind: String(raw?.kind || '').trim(),
      part: String(raw?.part || providerPart || '').trim() || undefined,
    };
  }

  /** An action with nowhere to go is not one. Ids are namespaced by provider so two plugins cannot collide. */
  private normalizeAction(raw: IEntityRecordAction, providerKey: string, providerPart?: string): IEntityRecordAction | null {
    const id = String(raw?.id ?? '').trim();
    const label = String(raw?.label ?? '').trim();
    const href = String(raw?.href ?? '').trim();
    if (!id || !label || !href) return null;
    const unavailable = String(raw?.unavailable ?? '').trim() || undefined;
    return { id: `${providerKey}:${id}`, label, href, icon: raw?.icon, part: String(raw?.part || providerPart || '').trim() || undefined, unavailable };
  }

  private groupItems(items: IEntityRecordItem[]): IEntityRecordGroup[] {
    const order: string[] = [];
    const buckets = new Map<string, IEntityRecordItem[]>();
    for (const item of items) {
      if (!buckets.has(item.group)) {
        buckets.set(item.group, []);
        order.push(item.group);
      }
      buckets.get(item.group)!.push(item);
    }
    return order.map((group) => ({ group, items: buckets.get(group)! }));
  }

  private byDateDesc(a: IEntityRecordItem, b: IEntityRecordItem): number {
    const da = a?.date ? Date.parse(a.date) : 0;
    const db = b?.date ? Date.parse(b.date) : 0;
    return (Number.isFinite(db) ? db : 0) - (Number.isFinite(da) ? da : 0);
  }
}
