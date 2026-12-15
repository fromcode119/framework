import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { GeoDatabaseKind } from '@core/geo/enums/geo-database-kind.enum';
import { GeoDatabaseSource } from '@core/geo/geo-database-source';
import { GeoDatabaseStore } from '@core/geo/geo-database-store';
import { IGeoDatabaseStatus } from '@core/geo/interfaces/geo-database-status.interface';

/**
 * Keeps the IP databases (city and network) in the state the operator chose (`geo_ip_lookup`).
 *
 * On: install the current month's editions when newer ones exist — the previous month's when the
 * current one is not published yet. Off: remove the files, so no location data stays on the server.
 * Checked at boot, daily, and whenever the operator presses "Update now" or changes the switch. Runs in
 * the api only; the extension host just reads the shared files.
 */
export class GeoDatabaseUpdater {
  private static readonly INTERVAL_MS = 86_400_000;
  private static instance: GeoDatabaseUpdater | null = null;

  /** The one updater of this api process — the boot sequence starts it, the admin routes ask it. */
  static for(db: any, logger: { info(message: string): void; error(message: string, error?: unknown): void }): GeoDatabaseUpdater {
    GeoDatabaseUpdater.instance ??= new GeoDatabaseUpdater(db, logger);
    return GeoDatabaseUpdater.instance;
  }

  private timer: ReturnType<typeof setInterval> | null = null;
  private running: Promise<IGeoDatabaseStatus> | null = null;

  constructor(
    private readonly db: any,
    private readonly logger: { info(message: string): void; error(message: string, error?: unknown): void },
    private readonly store: GeoDatabaseStore = new GeoDatabaseStore(),
    private readonly now: () => Date = () => new Date(),
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  start(): void {
    void this.apply();
    this.timer = setInterval(() => { void this.apply(); }, GeoDatabaseUpdater.INTERVAL_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async enabled(): Promise<boolean> {
    try {
      const row = await this.db.findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.GEO_IP_LOOKUP });
      return CoercionUtils.toBoolean(row?.value) === true;
    } catch {
      return false;
    }
  }

  async status(): Promise<IGeoDatabaseStatus> {
    const state = this.store.readState();
    return {
      enabled: await this.enabled(),
      ...this.store.installed(GeoDatabaseKind.CITY),
      network: this.store.installed(GeoDatabaseKind.NETWORK),
      lastCheckedAt: state.lastCheckedAt,
      lastError: state.lastError,
      source: GeoDatabaseSource.attribution(),
    };
  }

  /** Bring the file in line with the switch. One run at a time; a caller during a run gets its result. */
  apply(): Promise<IGeoDatabaseStatus> {
    if (!this.running) {
      this.running = this.run().finally(() => { this.running = null; });
    }
    return this.running;
  }

  private async run(): Promise<IGeoDatabaseStatus> {
    const kinds = [GeoDatabaseKind.CITY, GeoDatabaseKind.NETWORK];
    try {
      if (!(await this.enabled())) {
        if (kinds.map((kind) => this.store.remove(kind)).some(Boolean)) {
          this.store.writeState({ lastError: '' });
          this.logger.info('[geo] IP lookups switched off; the databases were removed.');
        }
        return this.status();
      }
      const errors: string[] = [];
      for (const kind of kinds) errors.push(await this.bringUpToDate(kind));
      this.store.writeState({ lastCheckedAt: this.now().toISOString(), lastError: errors.filter(Boolean).join('; ') });
      return this.status();
    } catch (error) {
      this.logger.error('[geo] Updating the IP databases failed', error);
      this.store.writeState({ lastCheckedAt: this.now().toISOString(), lastError: String((error as Error)?.message ?? error) });
      return this.status();
    }
  }

  /**
   * Install the newest published edition of one database unless it is already there. Answers why it
   * could not, or '' — an older edition staying in place while the new month is unpublished is normal.
   */
  private async bringUpToDate(kind: GeoDatabaseKind): Promise<string> {
    const current = GeoDatabaseSource.editionFor(this.now());
    const installed = this.store.installed(kind).edition;
    let failure = '';
    for (const edition of [current, GeoDatabaseSource.previousEdition(current)]) {
      if (installed && edition <= installed) return '';
      try {
        await this.store.install(edition, this.fetcher, kind);
        this.logger.info(`[geo] Installed the IP ${kind.value} database, edition ${edition}.`);
        return '';
      } catch (error) {
        failure = `${kind.value} ${edition}: ${String((error as Error)?.message ?? error)}`;
      }
    }
    return installed ? '' : failure;
  }
}
