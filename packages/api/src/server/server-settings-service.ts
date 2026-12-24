/** ServerSettingsService — settings cache management. Extracted from APIServer (ARC-007). */

import { BackupKeepSync } from '@api/services/backup-keep-sync';
import { ProcessSignal, ProcessSignals } from '@fromcode119/core';
import { ApplicationUrlUtils, Logger } from '@fromcode119/core';
import { SystemConstants } from '@fromcode119/core';
import { CacheManager } from '@fromcode119/cache';
import { RateLimitSettingsUtils } from '@api/utils/rate-limit-settings-utils';
import { SystemSettingRegistry } from '@fromcode119/core';
import { GatewayReloadClient } from '@api/services/tenants/gateway-reload-client';
import { TenantMode } from '@fromcode119/core';

export class ServerSettingsService {
  private settingsInterval?: NodeJS.Timeout;

  constructor(
    private readonly db: any,
    private readonly cache: CacheManager,
    private readonly settingsCache: Map<string, string>,
    private readonly logger: Logger,
  ) {}

  async setupSettingsSync() {
    await this.refreshSettingsCache();
    const interval = process.env.NODE_ENV === 'development' ? 10 * 1000 : 5 * 60 * 1000;
    this.settingsInterval = setInterval(() => {
      this.refreshSettingsCache().catch((err) => this.logger.error('Background cache sync failed: ' + err));
    }, interval);
  }

  /**
   * Re-read the settings the moment an admin saves one, instead of after the next poll.
   *
   * Everything that reads through this cache -- the rate limiter's budgets and its internal-client
   * allowlist, CORS, the maintenance gate -- was answering with the PREVIOUS value for up to five
   * minutes in production. The operator saw the new number read back on the screen while the platform
   * went on enforcing the old one, which is indistinguishable from a control that does nothing. The
   * settings controller already announces every change; this listens.
   */
  /**
   * The settings that decide WHICH HOST reaches which app. Saving one of these has to reach the
   * gateway, not just this process.
   */
  private static readonly ROUTING_KEYS: readonly string[] = [
    SystemConstants.META_KEY.ADMIN_URL,
    SystemConstants.META_KEY.API_URL,
    SystemConstants.META_KEY.FRONTEND_URL,
    SystemConstants.META_KEY.SITE_URL,
    SystemConstants.META_KEY.PLATFORM_DOMAIN,
    // Not a host, but the routing map is built differently while setup is running
    // (`TenantRouteMap.build(..., SetupMode.isActive())`), so finishing setup must reach it too.
    SystemConstants.META_KEY.SETUP_COMPLETED,
    // Not a host either, but it travels with the map: whose PROXY header the gateway believes.
    SystemConstants.META_KEY.TRUSTED_RELAYS,
    // Edge protection travels with it too, so switching "under attack" takes effect at once.
    SystemConstants.META_KEY.EDGE_UNDER_ATTACK,
    SystemConstants.META_KEY.EDGE_CHALLENGE_CLEARANCE_MINUTES,
    SystemConstants.META_KEY.EDGE_CHALLENGE_EXEMPT_PATHS,
    SystemConstants.META_KEY.EDGE_CHALLENGE_TITLE,
    SystemConstants.META_KEY.EDGE_CHALLENGE_MESSAGE,
    SystemConstants.META_KEY.EDGE_BUSY_TITLE,
    SystemConstants.META_KEY.EDGE_BUSY_MESSAGE,
    SystemConstants.META_KEY.EDGE_RATE_LIMIT_PER_MINUTE,
    SystemConstants.META_KEY.EDGE_BLOCK_ATTACK_PATTERNS,
    SystemConstants.META_KEY.EDGE_BLOCKED_PATHS,
    SystemConstants.META_KEY.EDGE_BLOCKED_USER_AGENTS,
    SystemConstants.META_KEY.EDGE_SCANNER_BAN_AFTER,
    SystemConstants.META_KEY.EDGE_SCANNER_BAN_MINUTES,
    SystemConstants.META_KEY.EDGE_BLOCKED_COUNTRIES,
    SystemConstants.META_KEY.EDGE_CHALLENGED_COUNTRIES,
    SystemConstants.META_KEY.EDGE_BLOCKED_ADDRESSES,
  ];

  /** Returns the unsubscribe function. */
  subscribeToSettingsChanges(): () => void {
    // A signal, not the hook: every api process holds this cache, and each re-reads it on any save.
    return ProcessSignals.on(ProcessSignal.SETTINGS_WRITTEN, (payload: unknown, local: boolean) => {
      const refreshed = this.refreshSettingsCache().catch((err) => this.logger.error('Settings cache refresh after update failed: ' + err));
      // The gateway is told once, by the process that saved.
      if (!local) return;

      // A host change must also reach the GATEWAY, which keeps its own routing map. Without this the
      // new address only routed at the gateway's next refresh — and the operator, who had just seen
      // the value saved, met `unknown_host` in the meantime. The same push a tenant or certificate
      // change already uses, and best-effort for the same reason: a deployment with no gateway must
      // not turn a settings save into an error.
      //
      // AFTER the refresh, not beside it: the gateway re-reads the app URLs from this process's
      // settings map, so a push sent first fetched the OLD addresses and kept them until its own TTL.
      const keys = Array.isArray((payload as any)?.keys) ? (payload as any).keys.map(String) : [];
      if (!keys.some((key: string) => ServerSettingsService.ROUTING_KEYS.includes(key))) return;
      void refreshed.then(() => new GatewayReloadClient().notify());
    });
  }

  stopSettingsSync() {
    if (this.settingsInterval) {
      clearInterval(this.settingsInterval);
      this.settingsInterval = undefined;
    }
  }

  async refreshSettingsCache() {
    try {
      const hasMetaTable = await this.db.tableExists(SystemConstants.TABLE.META);
      if (!hasMetaTable) {
        this.logger.warn(`System meta table "${SystemConstants.TABLE.META}" not found. Skipping settings sync.`);
        return;
      }
      const rows = await this.db.find(SystemConstants.TABLE.META, { columns: { key: true, value: true, description: true, group: true } });
      if (rows && rows.length > 0) {
        this.logger.debug(`Synced ${rows.length} settings from DB.`);
      }
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (row && row.key) {
            this.settingsCache.set(row.key, row.value);
            await this.cache.set(`system_setting:${row.key}`, row.value);
          }
        }
      }
      await this.ensureDefaultSettings();
      // After a save, at start and on every refresh: the file the backup job reads follows the stored numbers.
      BackupKeepSync.apply(this.settingsCache, this.logger);
    } catch (err) {
      this.logger.error('Failed to sync settings cache: ' + err);
    }
  }

  /**
   * Keys that describe a SITE, which on a multi-site platform no longer belong to the platform row.
   *
   * `frontend_url` and `site_url` name a storefront. With one site that is the deployment itself and
   * the platform row is a reasonable place for it; with several, each site carries its own hosts and
   * a platform-level value is one tenant's address wearing the platform's hat. It has already caused
   * exactly that: a site's host claimed by the platform pass with a null tenant, and the site's own
   * Domains tab then reporting it had no hosts configured.
   *
   * So an EMPTY one stays empty here. Empty is the right answer — sites route by their own host —
   * and filling it from an environment variable that should not have been set would quietly recreate
   * the collision. `admin_url` and `api_url` are not in this list: those are the platform's own
   * addresses however many sites it serves.
   */
  private static isSiteOwnedOnMultiSite(key: string): boolean {
    if (!TenantMode.isEnabled()) return false;
    return key === SystemConstants.META_KEY.FRONTEND_URL || key === SystemConstants.META_KEY.SITE_URL;
  }

  async ensureDefaultSettings() {
    try {
      const hasMetaTable = await this.db.tableExists(SystemConstants.TABLE.META);
      if (!hasMetaTable) return;

      // DECLARED, not listed here. A setting's default, description and group now live beside its
      // scope and writability in `SystemSettingRegistry`, so a setting is declared in one place
      // instead of being half here and half in core. The app URLs among them are only knowable at
      // boot, so the registry holds those as thunks and resolves them now.
      const defaults = SystemSettingRegistry.seedDefaults();

      for (const d of defaults) {
        const existing = await this.db.findOne(SystemConstants.TABLE.META, { key: d.key });
        if (!existing) {
          await this.db.insert(SystemConstants.TABLE.META, d);
          this.settingsCache.set(d.key, d.value);
          await this.cache.set(`system_setting:${d.key}`, d.value);
        } else {
          // A SAVED value is the operator's, full stop. This branch used to overwrite site_url /
          // frontend_url / admin_url / platform_domain with the env-derived value whenever the saved one
          // matched a literal-text "legacy" test (the `framework.local` domain, plus ANY http loopback
          // URL) — on every cache refresh, i.e. every 10s in dev and every 5min in production. An
          // operator could set http://localhost:3002 in the admin, save, and find it silently reverted.
          // Defaults now apply on FIRST INSERT only; only the description/group metadata is reconciled.
          // An EMPTY row is not a saved value — it is a row that was created before this setting had
          // a default, or seeded when the environment had nothing to give. Filling it from the seed
          // changes no behaviour (an empty setting already falls through to the environment) but it
          // makes the ROW authoritative, which is what lets the environment variable be removed
          // afterwards. Without this, a deployment whose url rows are blank keeps working only for
          // as long as its env vars are there, and is silently one cleanup away from not resolving
          // its own hosts. A row with a value is still never touched — that was the bug this
          // insert-once rule exists to prevent.
          const storedValue = String(existing.value ?? '').trim();
          const seedValue = String(d.value ?? '').trim();
          if (!storedValue && seedValue && !ServerSettingsService.isSiteOwnedOnMultiSite(d.key)) {
            await this.db.update(SystemConstants.TABLE.META, { key: d.key }, { value: d.value });
            existing.value = d.value;
            this.logger.info(`Filled empty setting "${d.key}" from its declared default so the row, not the environment, is what answers.`);
          }

          if (existing.key) { this.settingsCache.set(existing.key, existing.value); await this.cache.set(`system_setting:${existing.key}`, existing.value); }
          if (existing.description !== d.description || existing.group !== d.group) {
            await this.db.update(SystemConstants.TABLE.META, { key: d.key }, { description: d.description, group: d.group });
          }
        }
      }
    } catch (e) {
      this.logger.error('Failed to ensure default settings: ' + e);
    }
  }

}
