import { PersonalDataJournal } from '@core/plugin/services/people/enums/personal-data-journal.enum';
import { RequestContextUtils } from '@core/context/request-context';
import { PersonalDataSubjectReader } from '@core/plugin/services/people/personal-data-subject-reader';
import { IPersonalDataErasure } from '@core/plugin/services/interfaces/personal-data-erasure.interface';
import { IPersonalDataSubject } from '@core/plugin/services/interfaces/personal-data-subject.interface';

/**
 * The two JOURNALS — the audit trail and the system log — and why they are a case of their own.
 *
 * They are anonymised, never deleted: a row removed from the audit trail is the security record and
 * this platform's Art. 12 evidence destroyed alongside the personal data, which is not what erasure
 * asks for. And they are the only tables where one row can carry several people, so they are matched
 * by scanning rather than by a foreign key.
 *
 * Split out of `PersonalDataErasureService` with its own scoping rule, because that rule is subtle
 * enough to be worth reading on its own — see `anonymise`.
 *
 * A journal holds millions of rows, so it is never read whole: the database picks the rows that can name
 * the subject, and they are handled a page at a time.
 */
export class PersonalDataJournalService {
  /** What replaces an identifier. Recognisable as a tombstone, never mistakable for a real value. */
  static readonly TOMBSTONE = '[erased]';
  /** How many rows of a journal are held at once. */
  private static readonly PAGE = 500;

  constructor(private readonly db: any) {}

  /**
   * Strip the identifiers, keep the record.
   *
   * An audit row's value is `action`/`resource`/`status` — what was attempted and whether it was
   * allowed. That survives; the `userId`/`email`/`ip` inside the metadata do not. Deleting the row
   * would destroy the security record and this platform's Art. 12 evidence along with the personal
   * data, which is not what erasure asks for.
   */
  async anonymise(journal: PersonalDataJournal, subject: IPersonalDataSubject, strategy: string): Promise<IPersonalDataErasure> {
    const { table, blob, isAudit } = journal;

    const scrubRows = async (): Promise<IPersonalDataErasure> => {
      let anonymised = 0;
      for await (const row of this.matchingRows(journal, subject)) {
        const scrubbed = PersonalDataJournalService.scrub(row?.[blob]);
        const patch: Record<string, unknown> = { [blob]: scrubbed };
        if (!isAudit) patch.message = PersonalDataJournalService.scrubText(String(row?.message ?? ''), subject);
        await this.db.update(table, { id: row.id }, patch);
        anonymised += 1;
      }
      return { strategy, erased: 0, anonymised, retained: 0, remaining: 0 };
    };

    // INSIDE A REQUEST, stay in the site's own scope. The journal policy admits a platform-admin
    // connection to READ every tenant's rows but its WITH CHECK has no platform clause at all, so
    // that connection can only write rows with `tenant_id IS NULL`: scrubbing a site's journal under
    // the marker selected the rows, tried to update them, and the whole erasure died with
    // "new row violates row-level security policy". Every self-delete by anyone who had ever signed
    // in failed that way, because signing in is what puts your address in the log.
    //
    // The site's own scope is also the RIGHT scope, not merely the one that works: a DSAR is made to
    // one controller about one site, and reading under the marker was pulling back other sites'
    // journal rows for the same person — rows that request was never about.
    //
    // With no tenant there is no site to scope to, and the marker is what reaches the PLATFORM's own
    // rows (`tenant_id IS NULL`), which that same WITH CHECK does allow.
    if (RequestContextUtils.getTenantId()) return scrubRows();
    return await this.db.withPlatformAdmin(scrubRows);
  }

  /**
   * The subject's rows, each once: those naming their address, then those naming their account.
   * The database's text search finds every row that can match and some that do not (an account id is also
   * part of other numbers), so each row is still checked here.
   */
  private async *matchingRows(journal: PersonalDataJournal, subject: IPersonalDataSubject): AsyncGenerator<any> {
    const { blob, isAudit } = journal;
    const email = String(subject?.email ?? '').trim().toLowerCase();
    const userId = PersonalDataSubjectReader.userIdOf(subject);
    const namesAddress = (row: any): boolean => {
      if (!email) return false;
      if (String(PersonalDataJournalService.asObject(row?.[blob]).email ?? '').toLowerCase() === email) return true;
      // Only the system log puts identifiers in its `message`; an audit row's message is the action.
      return !isAudit && String(row?.message ?? '').toLowerCase().includes(email);
    };
    // Not `namesAddress` again below: a database that minds the case of a letter in JSON (MySQL) can miss one here.
    const seen = new Set<unknown>();
    if (email) {
      const search = { columns: isAudit ? [blob] : [blob, 'message'], value: email };
      for await (const row of this.pages(journal, {}, search)) {
        if (!namesAddress(row)) continue;
        seen.add(row.id);
        yield row;
      }
    }
    if (userId) {
      const search = { columns: [blob], value: userId };
      for await (const row of this.pages(journal, { [blob]: { contains: 'userId' } }, search)) {
        const named = PersonalDataJournalService.asObject(row?.[blob]).userId;
        if (named != null && String(named) === userId && !seen.has(row.id)) yield row;
      }
    }
  }

  /** The journal's rows under this filter, oldest first, one page in memory at a time. */
  private async *pages(
    journal: PersonalDataJournal,
    where: Record<string, unknown>,
    search: { columns: string[]; value: string },
  ): AsyncGenerator<any> {
    const limit = PersonalDataJournalService.PAGE;
    for (let after = 0; ;) {
      const rows: any[] = await this.db.find(journal.table, {
        where: { ...where, id: { gt: after } }, search, orderBy: { id: 'asc' }, limit,
      });
      yield* rows;
      if (rows.length < limit) return;
      after = Number(rows[rows.length - 1].id);
    }
  }

  private static scrub(blob: unknown): Record<string, unknown> {
    const bag = PersonalDataJournalService.asObject(blob);
    for (const field of ['userId', 'email', 'ip', 'ipAddress', 'userAgent']) {
      if (field in bag) bag[field] = PersonalDataJournalService.TOMBSTONE;
    }
    return bag;
  }

  private static scrubText(message: string, subject: IPersonalDataSubject): string {
    const email = String(subject?.email ?? '').trim();
    if (!email) return message;
    return message.split(email).join(PersonalDataJournalService.TOMBSTONE);
  }

  private static asObject(blob: unknown): Record<string, any> {
    if (blob && typeof blob === 'object') return { ...(blob as Record<string, any>) };
    try {
      const parsed = JSON.parse(String(blob ?? '{}'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  /**
   * Counted in the SAME scope the scrub runs in, or the number is about rows the scrub will never
   * reach.
   *
   * The export reports this count and an erasure acts on `anonymise`'s rows. Under the platform
   * marker the count spans every site — the marker is admitted for reading, which is why this never
   * failed the way the write did — so a request about site A reported that person's journal rows
   * across the whole deployment, and the figure could never fall to zero no matter how many times
   * the erasure ran. Two numbers describing two different sets, one of them presented to a data
   * subject as the answer about their data.
   */
  async count(journal: PersonalDataJournal, subject: IPersonalDataSubject): Promise<number> {
    const rows = async (): Promise<number> => {
      let count = 0;
      for await (const _row of this.matchingRows(journal, subject)) count += 1;
      return count;
    };
    if (RequestContextUtils.getTenantId()) return rows();
    return await this.db.withPlatformAdmin(rows);
  }
}
