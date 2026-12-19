import { SystemConstants } from '@core/constants/system.constants';
import { IDatabaseManager } from '@fromcode119/database';

/**
 * Counters on a claimed key (`_system_plugin_key_counters`), shared by whichever site holds the key: a count
 * kept here follows the key when it is released and claimed again elsewhere. Framework-only, on the raw
 * connection; the platform proxy lets only the key's current owner read or advance it.
 *
 * Advancing is optimistic, as `meta.advanceCounter`: the update names the value it read, so two concurrent
 * callers never take the same number — the loser reads again.
 */
export class PluginPlatformKeyCounters {
  private static readonly ATTEMPTS = 6;

  constructor(private readonly db: IDatabaseManager) {}

  async read(slug: string, key: string, name: string): Promise<number> {
    const row = await this.db.findOne(SystemConstants.TABLE.PLUGIN_KEY_COUNTERS, { plugin_slug: slug, claim_key: key, name });
    const value = Number(row?.value);
    return Number.isFinite(value) ? value : 0;
  }

  /** Adds one and returns the new value. */
  async advance(slug: string, key: string, name: string): Promise<number> {
    const where = { plugin_slug: slug, claim_key: key, name };
    for (let attempt = 0; attempt < PluginPlatformKeyCounters.ATTEMPTS; attempt++) {
      const row = await this.db.findOne(SystemConstants.TABLE.PLUGIN_KEY_COUNTERS, where);
      if (!row) {
        try {
          await this.db.insert(SystemConstants.TABLE.PLUGIN_KEY_COUNTERS, { ...where, value: '1', updated_at: new Date() });
          return 1;
        } catch {
          // Another caller created the row first: read it again and advance that.
          continue;
        }
      }
      const current = Number(row.value);
      const next = (Number.isFinite(current) ? current : 0) + 1;
      if (await this.db.update(SystemConstants.TABLE.PLUGIN_KEY_COUNTERS, { ...where, value: row.value }, { value: String(next), updated_at: new Date() })) return next;
    }
    throw new Error(`Could not advance the counter "${name}" on key "${key}" after ${PluginPlatformKeyCounters.ATTEMPTS} attempts`);
  }
}
