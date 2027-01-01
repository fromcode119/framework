import { AppPathConstants } from '@core/constants/app-path.constants';
import { RouteConstants } from '@core/constants/route.constants';
import { SystemMetaKeys } from '@core/constants/system-meta-keys.constants';
import { SystemTables } from '@core/constants/system-tables.constants';
import { SystemApiPaths } from '@core/constants/system-api-paths.constants';
import { StorageConstants } from '@core/constants/storage.constants';
import { PublicRouteConstants } from '@core/constants/public-route.constants';

/**
 * System-reserved database tables.
 * Plugins should use these names instead of hardcoded strings.
 */
export class SystemConstants {
  private static readonly ROUTE_SEGMENTS = RouteConstants.SEGMENTS;

  /** Every physical table the framework owns — see {@link SystemTables}. */
  static readonly TABLE = SystemTables.ALL;

  /**
   * Well-known keys in the system meta table.
   */
  /**
   * Where the site's public SYSTEM settings sit inside the runtime `globalSettings`, beside each
   * plugin's public settings (keyed by plugin slug). A plugin slug cannot start with `_`, so no plugin
   * can claim it.
   */
  static readonly PUBLIC_SETTINGS_NAMESPACE = '_system';
  /** Beside it in the storefront's settings: the features open to whoever asked (`IOpenFeaturesSettings`). */
  static readonly OPEN_FEATURES_NAMESPACE = '_features';

  /**
   * The storefront's default for `META_KEY.SSR_GENERATION_CAP` when the operator has not set one.
   * Mirrored by the Infrastructure page's placeholder — one number, stated in one place.
   */
  static readonly SSR_GENERATION_CAP_DEFAULT = 4;

  /**
   * The values of `META_KEY.SSR_RENDERER`. NATIVE serves the native renderer's page and falls back to the
   * Node world whenever it is not ready or fails. NODE renders every page in a Node world. COMPARE does the
   * same as NODE and, beside it, renders the page with the native renderer and logs whether the two are
   * identical, so a site can be checked on its real traffic without a visitor seeing the native output.
   * A site with no value of its own (or one nobody recognises) uses `SSR_RENDERER_DEFAULT`, the seed's value.
   */
  static readonly SSR_RENDERER_NODE = 'node';
  static readonly SSR_RENDERER_COMPARE = 'compare';
  static readonly SSR_RENDERER_NATIVE = 'native';
  static readonly SSR_RENDERER_DEFAULT = SystemConstants.SSR_RENDERER_NATIVE;

  /**
   * Plugin isolation (T5): the platform defaults the Infrastructure page shows as placeholders. An
   * isolated plugin runs in its own process with this heap ceiling and this per-invocation deadline.
   */
  static readonly PLUGIN_ISOLATION_MEMORY_MB_DEFAULT = 256;
  static readonly PLUGIN_ISOLATION_TIMEOUT_MS_DEFAULT = 30_000;
  /** What one plugin a SITE uploaded may hold of the shared machine: a share of one core, and resident memory. */
  static readonly PLUGIN_ISOLATION_SITE_CPU_PERCENT_DEFAULT = 50;
  static readonly PLUGIN_ISOLATION_SITE_MEMORY_MB_DEFAULT = 384;
  /** Everything one site plugin's user keeps on disk, and the processes + threads it may run at once (a guest runs ~7). */
  static readonly PLUGIN_ISOLATION_SITE_DISK_MB_DEFAULT = 100;
  static readonly PLUGIN_ISOLATION_SITE_MAX_TASKS_DEFAULT = 64;

  /**
   * What a SITE may store in themes it uploads itself, when the platform has not set a limit. The
   * Infrastructure page names these as its placeholders, so an empty field states what it resolves to.
   */
  static readonly TENANT_THEME_MAX_MB_DEFAULT = 25;
  static readonly TENANT_THEME_MAX_COUNT_DEFAULT = 5;
  /** The same for a site's own plugins. A plugin ships bundled server code, so more room than a theme. */
  static readonly TENANT_PLUGIN_MAX_MB_DEFAULT = 50;
  static readonly TENANT_PLUGIN_MAX_COUNT_DEFAULT = 5;

  /**
   * Theme render hosts (T5b): each resident server-render world is its own process with this heap
   * ceiling and this per-render deadline. Placeholders on the Infrastructure page mirror these.
   */
  static readonly SSR_RENDER_MEMORY_MB_DEFAULT = 512;

  /**
   * Background-job defaults. A job that throws used to be gone: nothing set `attempts`, so BullMQ's
   * default of one applied, nobody was told, and completed jobs stayed in Redis for ever.
   */
  static readonly QUEUE_JOB_ATTEMPTS_DEFAULT = 3;
  /** First retry delay; BullMQ doubles it per attempt under an exponential backoff. */
  static readonly QUEUE_JOB_BACKOFF_MS_DEFAULT = 5_000;
  /** How many finished jobs to keep for inspection before Redis starts discarding the oldest. */
  static readonly QUEUE_KEEP_COMPLETED_DEFAULT = 100;
  /** Failures are kept longer than successes: they are the ones somebody needs to read. */
  static readonly QUEUE_KEEP_FAILED_DEFAULT = 500;
  static readonly QUEUE_CONCURRENCY_DEFAULT = 1;
  static readonly SSR_RENDER_TIMEOUT_MS_DEFAULT = 10_000;

  /**
   * OS identities (T5c). The app processes give up root for RUN_AS_USER the moment they start; each
   * isolated plugin runs as PLUGIN_UID_BASE plus the number the registry assigned it (kept in
   * `_system_plugins.isolation_uid`, so a plugin keeps its files across restarts); every theme render
   * host runs as THEME_UID. None of these need a passwd entry — the kernel only needs the number.
   * RUNTIME_DIR holds the per-guest socket directories the privileged spawner creates.
   */
  static readonly PROCESS_ISOLATION = {
    RUN_AS_USER: 'node',
    PLUGIN_UID_BASE: 20000,
    THEME_UID: 21000,
    RUNTIME_DIR: '/run/fromcode',
  } as const;

  /** Well-known keys in the system meta table — see {@link SystemMetaKeys}. */
  static readonly META_KEY = SystemMetaKeys.ALL;

  /** Every API path the framework serves — see {@link SystemApiPaths}. */
  static readonly API_PATH = SystemApiPaths.ALL;

  /**
   * Paths the admin and frontend apps serve for the api to call directly, server to server.
   *
   * Not part of `API_PATH`: these live on the Next apps themselves, not behind the api's versioned
   * prefix, and they authenticate with {@link InternalServiceAuth}'s shared secret rather than a
   * session. Declared here so the caller and the two receivers cannot drift.
   */
  static readonly INTERNAL_APP_PATH = {
    /** Exits the app so its supervisor restarts it. */
    RESTART: '/internal/restart',
    /** What the frontend can see of the theme/plugin server bundles it renders from. Read-only. */
    SSR_STATUS: '/internal/ssr-status',
    /** What the frontend found when it ran one site's pages with the native renderer. Read-only. */
    NATIVE_STATUS: '/internal/native-status',
  } as const;

  /**
   * Frontend app routes (non-API page paths).
   */
  static readonly APP_PATH = {
  AUTH: AppPathConstants.AUTH,
  ADMIN: AppPathConstants.ADMIN
  } as const;

  /**
   * Storage / upload infrastructure configuration keys.
   */
  /**
   * On-disk layout INSIDE a theme package. The `ui` directory is also the `ui` segment of the served
   * route (`API_PATH.THEMES.UI`), which is why a served asset path maps onto disk one-for-one — see
   * `MediaPathUtils.resolveSafeThemeAssetDiskPath`. It was written out as a bare `'ui'` in four places.
   */
  static readonly THEME_DIR = {
    UI: 'ui',
  } as const;

  /** Where tenant archives (exports, pre-delete safety copies) live under the backups root. */
  static readonly BACKUPS = {
    TENANTS_SUBDIR: 'tenants',
    /** The packages sold sites are taken away with, one folder per workspace. */
    OWN_COPIES_SUBDIR: 'own-copies',
  };

  static readonly STORAGE = StorageConstants.ALL;

  /**
   * The shortest audit-retention window the platform will accept, in days.
   *
   * Six months, because `packages/ai/src/extension.ts` declares `_system_audit_logs` the EU AI Act
   * Art. 12 record-keeping store and Art. 19/26 expect those records to survive six months. This is
   * enforced as a REFUSAL with a stated reason, never a silent clamp: an operator who asks for 30
   * days is told why they cannot have it, rather than being given 180 and left believing they got
   * 30. Keeping forever (an empty value) is always allowed — the floor is a minimum, not a schedule.
   */
  static readonly AUDIT_RETENTION_MIN_DAYS = 180;

  /**
   * Route prefix strings used for internal permission checks.
   */
  static readonly PUBLIC_ROUTE_PREFIXES = {
    PLUGIN_ASSETS: PublicRouteConstants.PLUGIN_ASSETS_PREFIX,
    THEME_ASSETS: PublicRouteConstants.THEME_ASSETS_PREFIX,
  } as const;

}
