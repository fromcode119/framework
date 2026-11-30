import { randomUUID } from 'crypto';
import { RequestContextUtils } from '@core/context/request-context';
import { Logger } from '@core/logging';
import { AppliedErasureStore } from '@core/plugin/services/people/replay/applied-erasure-store';
import type { ErasureLedger } from '@core/plugin/services/people/replay/erasure-ledger';
import { PersonalDataSubjectReader } from '@core/plugin/services/people/personal-data-subject-reader';
import type { IPersonalDataSubject } from '@core/plugin/services/interfaces/personal-data-subject.interface';
import type { IErasureRecord } from '@core/plugin/services/people/replay/interfaces/erasure-record.interface';

/** Writes each erasure down as an ids-only record that can find the same rows again in a backup. */
export class ErasureRecorder {
  private static readonly logger = new Logger({ namespace: 'personal-data' });

  /**
   * Runs an erasure between its two entries. The ledger is written BEFORE anything is touched, while the
   * rows that identify the subject still exist; the database is marked after, as having had this erasure.
   * A dataset that failed is reported in the outcome as before and is marked too: the account it is found
   * by is already gone here, so a replay on THIS database could only find nothing. A mark that cannot be
   * written is logged, never thrown: the data is gone, and the person must not be told it was not.
   */
  static async around<T extends object>(
    input: { db: any; ledger: ErasureLedger; reader: PersonalDataSubjectReader; subject: IPersonalDataSubject; signInLocked: boolean },
    policy: { pluginSlug: string; key: string; strategy: string }[],
    work: () => Promise<T>,
  ): Promise<T> {
    const strategies = Object.fromEntries(policy.map((row) => [`${row.pluginSlug}:${row.key}`, row.strategy]));
    const record = await ErasureRecorder.describe(input.reader, input.subject, strategies, input.signInLocked);
    if (record) input.ledger.append(record);

    const results = await work();
    if (record) {
      await new AppliedErasureStore(input.db)
        .mark(record.id, Object.keys(results))
        .catch((error: unknown) => ErasureRecorder.logger.error(
          `Erasure ${record.id} ran but could not be marked as applied: ${String((error as Error)?.message ?? error)}`,
        ));
    }
    return results;
  }

  static async describe(
    reader: PersonalDataSubjectReader,
    subject: IPersonalDataSubject,
    strategies: Record<string, string>,
    signInLocked: boolean,
  ): Promise<IErasureRecord | null> {
    const user = await reader.findUser(subject);
    const persons = await reader.findPeople(subject);
    if (!user && persons.length === 0) {
      ErasureRecorder.logger.warn(
        'An erasure matched no account and no person record, so it cannot be applied again after a restore.',
      );
      return null;
    }
    return {
      id: randomUUID(),
      erasedAt: new Date().toISOString(),
      tenantId: RequestContextUtils.getTenantId() ? String(RequestContextUtils.getTenantId()) : null,
      userId: user ? String(user.id) : null,
      accountCreatedAt: user ? ErasureRecorder.createdAt(user) : null,
      persons: persons.map((person) => ({ id: String(person.id), createdAt: ErasureRecorder.createdAt(person) })),
      strategies,
      signInLocked,
    };
  }

  /** A row's creation time in one spelling, whichever way the driver hands it over. */
  static createdAt(row: Record<string, any>): string | null {
    const value = row?.createdAt ?? row?.created_at;
    if (value == null || value === '') return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
  }
}
