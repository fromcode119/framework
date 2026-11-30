import { SystemConstants } from '@core/constants/system.constants';
import { ErasureRecorder } from '@core/plugin/services/people/replay/erasure-recorder';
import type { IErasureRecord } from '@core/plugin/services/people/replay/interfaces/erasure-record.interface';

/**
 * Ledger records for accounts erased before there was a ledger, built from what the database still
 * holds: the tombstoned account's id and creation date, and the self-delete's log line. Ids, dates and
 * strategy names only.
 */
export class ErasureBackfill {
  private static readonly TOMBSTONE = /^erased-(\d+)-\d+@deleted\.invalid$/;

  constructor(private readonly db: any) {}

  /**
   * `known` is the account ids the ledger already holds. `fallbackSite` is the site of an account with
   * no log line; without one such an account is returned in `unplaced` and not recorded.
   */
  async records(
    strategies: Record<string, string>,
    known: Set<string>,
    fallbackSite: string | null,
  ): Promise<{ records: IErasureRecord[]; unplaced: string[] }> {
    const users: any[] = await this.db.find(SystemConstants.TABLE.USERS, { where: {}, limit: 0 });
    const records: IErasureRecord[] = [];
    const unplaced: string[] = [];
    for (const user of users) {
      const userId = String(user.id);
      if (ErasureBackfill.TOMBSTONE.exec(String(user.email))?.[1] !== userId || known.has(userId)) continue;
      // A site's log row is visible only to a connection that carries the platform marker.
      const line: any = await this.db.withPlatformAdmin(() => this.db.findOne(
        SystemConstants.TABLE.LOGS, { message: `Account self-deleted for user ${userId}` },
      ));
      const tenantId = String(line?.tenantId ?? line?.tenant_id ?? fallbackSite ?? '') || null;
      const erasedAt = new Date(line?.timestamp ?? user.updatedAt ?? user.updated_at);
      if (!tenantId || Number.isNaN(erasedAt.getTime())) {
        unplaced.push(userId);
        continue;
      }
      records.push({
        id: `backfill-${userId}`,
        erasedAt: erasedAt.toISOString(),
        tenantId,
        userId,
        accountCreatedAt: ErasureRecorder.createdAt(user),
        persons: [],
        strategies,
        signInLocked: Boolean(line),
      });
    }
    return { records, unplaced };
  }
}
