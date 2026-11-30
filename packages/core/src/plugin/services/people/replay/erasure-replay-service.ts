import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { Logger } from '@core/logging';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { PersonalDataDatasetKey } from '@core/plugin/services/people/enums/personal-data-dataset-key.enum';
import { PersonalDataStrategy } from '@core/plugin/services/people/enums/personal-data-strategy.enum';
import { PersonalDataErasureService } from '@core/plugin/services/people/personal-data-erasure-service';
import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';
import { AppliedErasureStore } from '@core/plugin/services/people/replay/applied-erasure-store';
import { ErasureLedger } from '@core/plugin/services/people/replay/erasure-ledger';
import { ErasureRecorder } from '@core/plugin/services/people/replay/erasure-recorder';
import type { IPersonalDataSubject } from '@core/plugin/services/interfaces/personal-data-subject.interface';
import type { IErasureRecord } from '@core/plugin/services/people/replay/interfaces/erasure-record.interface';
import type { IPersonalDataChoiceMap } from '@core/plugin/services/people/interfaces/personal-data-choice-map.interface';

/**
 * Erases again whoever a restored database brought back: every ledger record this database has not had
 * is run through the same `PersonalDataErasureService` as the first time, in the same site, with the
 * strategies that ran then.
 *
 * It must run where plugins are loaded, because their datasets (and the files behind them) are erased by
 * their own code. A dataset that fails, or whose plugin is not available, stays pending and is tried
 * again. The account and the person record are erased LAST and only once everything else has run, since
 * their address is what every other row is found by — erased first, a retry would find nothing and call
 * that done.
 */
export class ErasureReplayService {
  private static readonly logger = new Logger({ namespace: 'personal-data' });
  private static readonly PLATFORM_PREFIX = 'platform:';
  private static readonly IDENTITY = [PersonalDataDatasetKey.ACCOUNT, PersonalDataDatasetKey.PERSON]
    .map((key) => `platform:${key.value}`);

  constructor(
    private readonly db: any,
    private readonly lockSignIn: (userId: string) => Promise<void>,
    private readonly ledger: ErasureLedger = new ErasureLedger(),
  ) {}

  /** Applies what is pending; answers with how many erasures are still not complete. */
  async run(): Promise<{ replayed: number; pending: number }> {
    const store = new AppliedErasureStore(this.db);
    const records = this.ledger.read();
    const applied = records.length ? await store.all() : new Map<string, Set<string>>();
    let replayed = 0;
    let pending = 0;

    for (const record of records) {
      const wanted = ErasureReplayService.outstanding(record, applied.get(record.id));
      if (wanted.length === 0) continue;
      try {
        const done = await this.inSite(record, wanted, () => this.replay(record, wanted));
        await store.mark(record.id, done);
        if (done.length === wanted.length) replayed += 1;
        else {
          pending += 1;
          ErasureReplayService.logger.warn(
            `Erasure ${record.id} is not complete: ${wanted.filter((id) => !done.includes(id)).join(', ')} still to run.`,
          );
        }
      } catch (error: any) {
        pending += 1;
        ErasureReplayService.logger.error(`Erasure ${record.id} could not be applied again: ${String(error?.message ?? error)}`);
      }
    }
    if (replayed) ErasureReplayService.logger.info(`Applied ${replayed} erasure(s) this database had not had.`);
    return { replayed, pending };
  }

  static outstanding(record: IErasureRecord, applied: Set<string> | undefined): string[] {
    return Object.keys(record.strategies).filter((id) => !applied?.has(id));
  }

  /** The site's request scope and connection binding. A site this database does not have holds nothing. */
  private async inSite(record: IErasureRecord, wanted: string[], work: () => Promise<string[]>): Promise<string[]> {
    const tenantId = record.tenantId;
    if (!tenantId) return work();
    if (!(await TenantResolverService.shared(this.db).resolveById(tenantId))) return wanted;
    return RequestContextUtils.storage.run({ tenantId }, () => this.db.withTenant(tenantId, work));
  }

  /** Returns the dataset ids that are now done. */
  private async replay(record: IErasureRecord, wanted: string[]): Promise<string[]> {
    const { userId, subjects } = await this.findSubjects(record);
    // Nothing of this person is in this database (the backup predates them, or the id is someone else's).
    if (subjects.length === 0) return wanted;
    if (userId && record.signInLocked) await this.lockSignIn(userId);

    const available = new Set(PersonalDataRegistry.listForCurrentTenant()
      .map((source) => PersonalDataRegistry.idOf(source.pluginSlug, source.key)));
    const plugin = wanted.filter((id) => !id.startsWith(ErasureReplayService.PLATFORM_PREFIX));
    const pluginDone = await this.apply(record, subjects, plugin.filter((id) => available.has(id)));

    const platform = wanted.filter((id) => id.startsWith(ErasureReplayService.PLATFORM_PREFIX));
    const others = platform.filter((id) => !ErasureReplayService.IDENTITY.includes(id));
    const done = [...pluginDone, ...(await this.apply(record, subjects, others))];
    if (done.length < plugin.length + others.length) return done;

    const identity = platform.filter((id) => ErasureReplayService.IDENTITY.includes(id));
    return [...done, ...(await this.apply(record, subjects, identity))];
  }

  private async apply(record: IErasureRecord, subjects: IPersonalDataSubject[], ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const service = new PersonalDataErasureService(this.db);
    const options = { overrides: ErasureReplayService.choices(record) };
    const failed = new Set<string>();
    for (const subject of subjects) {
      const results = await service.apply(subject, options, (id) => ids.includes(id));
      for (const id of ids) if (!results[id] || results[id].error) failed.add(id);
    }
    return ids.filter((id) => !failed.has(id));
  }

  /**
   * The subject as THIS database knows them, matched by id AND creation time. One entry per address the
   * rows carry; a row with no address is not searched for, so no dataset is ever asked to erase ''.
   */
  private async findSubjects(record: IErasureRecord): Promise<{ userId: string; subjects: IPersonalDataSubject[] }> {
    const user = record.userId ? await this.db.findOne(SystemConstants.TABLE.USERS, { id: record.userId }) : null;
    const account = user && ErasureRecorder.createdAt(user) === record.accountCreatedAt ? user : null;
    const userId = account ? String(account.id) : '';

    const subjects = new Map<string, IPersonalDataSubject>();
    const add = (email: unknown, personId?: string) => {
      const address = String(email ?? '').trim();
      if (address && !subjects.has(address.toLowerCase())) {
        subjects.set(address.toLowerCase(), { email: address, userId: userId || null, personId: personId ?? null });
      }
    };
    add(account?.email);
    for (const known of record.persons) {
      const person = await this.db.findOne(SystemConstants.TABLE.PEOPLE, { id: known.id });
      if (person && ErasureRecorder.createdAt(person) === known.createdAt) add(person.email, known.id);
    }
    return { userId, subjects: [...subjects.values()] };
  }

  private static choices(record: IErasureRecord): IPersonalDataChoiceMap {
    return Object.fromEntries(Object.entries(record.strategies).map(([id, strategy]) => [id, {
      strategy,
      reason: strategy === PersonalDataStrategy.RETAIN.value ? 'Kept when the erasure was first carried out.' : '',
    }]));
  }
}
