import { SystemConstants } from '@core/constants/system.constants';

/**
 * Which erasures THIS database has had, per dataset. It lives in the database on purpose: a restored
 * older database does not have the rows, and that absence is what says the erasure must run again.
 */
export class AppliedErasureStore {
  constructor(private readonly db: any) {}

  /** `erasureId` → the dataset ids this database has had erased. */
  async all(): Promise<Map<string, Set<string>>> {
    const rows: any[] = await this.db.find(SystemConstants.TABLE.APPLIED_ERASURES, { where: {}, limit: 0 });
    const applied = new Map<string, Set<string>>();
    for (const row of rows) {
      const id = String(row.erasureId ?? row.erasure_id);
      if (!applied.has(id)) applied.set(id, new Set());
      applied.get(id)!.add(String(row.dataset));
    }
    return applied;
  }

  async mark(erasureId: string, datasets: string[]): Promise<void> {
    for (const dataset of datasets) {
      await this.db.insert(SystemConstants.TABLE.APPLIED_ERASURES, { erasureId, dataset });
    }
  }
}
