import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression guard for the boot hand-off that was missing entirely: `ApiBootstrapService` built the
 * `ThemeManager`, gave it to the HTTP server, and never told the `PluginManager` about it. Every plugin's
 * `context.theme.*` then resolved to null / `{}` for the life of the process. The order matters as much
 * as the call: the hand-off must land BEFORE `discoverPlugins()` boots the plugins that read it in onInit.
 */
const calls: string[] = [];

const managerInstance = {
  db: null,
  setApiHost: vi.fn(),
  scheduler: { register: vi.fn(async () => {}) },
  init: vi.fn(async () => { calls.push('manager.init'); }),
  setThemeArchiveInstaller: vi.fn(),
  setCoreArchiveInstaller: vi.fn(),
  // A package this installation built arrives as a directory, not an archive.
  setThemeDirectoryInstaller: vi.fn(),
  setAppearanceDirectoryInstaller: vi.fn(),
  setAuth: vi.fn(),
  setThemeManager: vi.fn((themeManager: unknown) => { calls.push('manager.setThemeManager'); managerInstance.wired = themeManager; }),
  discoverPlugins: vi.fn(async () => { calls.push('manager.discoverPlugins'); }),
  // Boot subscribes to `system:settings:updated` so a changed marketplace URL takes effect on the
  // next request rather than the next restart. The real manager always has hooks — the settings
  // controller emits on them — so the stub carries them rather than the code guarding for their
  // absence.
  hooks: { on: vi.fn(), emit: vi.fn() },
  wired: null as unknown,
};

const themeManagerInstance = {
  init: vi.fn(async () => { calls.push('themeManager.init'); }),
  ensureActiveThemeDependencies: vi.fn(async () => {}),
  installFromZip: vi.fn(),
  activateTheme: vi.fn(),
};

vi.mock('dotenv', () => ({ default: { config: () => {} } }));
vi.mock('express', () => ({ default: { Router: () => ({ use: () => {} }) } }));
// The stub must carry the same surface bootstrap uses, or it passes for the wrong reason: `useTenantRoles`
// is how per-site roles reach the guard, and a stub without it fails the moment bootstrap wires it.
vi.mock('@fromcode119/auth', () => ({
  AuthManager: class {
    constructor(public secret: string) {}
    useTenantRoles(_resolver: unknown): void {}
  },
}));
vi.mock('@api/services/framework-account-page-contract-service', () => ({
  FrameworkAccountPageContractService: { register: () => {} },
}));
vi.mock('@fromcode119/core', () => ({
  // Supplies the bootstrap secrets rather than generating any: this suite is about theme wiring, and
  // the real service would write a file into the deployment's data directory.
  BootstrapSecretsService: { ensure: () => ({ generated: [], file: '', warnings: [] }) },
  // Answers "already configured", which is what keeps this suite on the path it is testing: an
  // unconfigured deployment serves the first-run wizard and returns before any theme wiring happens.
  DatabaseConnectionFileService: { adopt: () => [], isConfigured: () => true, file: () => '' },
  SetupMode: { configureUnconfigured: () => {} },
  HotReloadService: class { start() {} },
  HookEventUtils: { HOOK_EVENTS: { SYSTEM_CACHE_PURGE: 'system:cache:purge' } },
  SiteContentRevision: { bump: () => {} },
  ProcessSignals: { on: () => () => {}, announce: () => {} },
  ProcessSignal: { SETTINGS_WRITTEN: { value: 'settings-written' }, CACHE_PURGED: { value: 'cache-purged' } },
  LocalizationUtils: { normalizeLocaleCode: () => '' },
  Logger: class { info() {} warn() {} error() {} },
  PluginManager: class { constructor() { return managerInstance; } },
  PlatformSettingsService: { registerAccessor: () => {} },
  // The SITE half of the settings store, wired alongside it at boot.
  SiteMarketplaceUrl: { registerAccessor: () => {}, currentScopeKey: () => '' },
  SiteLocaleAccess: { configure: () => {}, invalidate: () => {} },
  SettingChangeInvalidators: { register: () => () => {}, dispatch: () => {} },
  SiteClockAccess: { configure: () => {} },
  RequestContextUtils: { getTenantId: () => undefined },
  // A site's own absolute URLs, handed the same database at boot. Present here for the same reason
  // as the line above: bootstrap wires it, so a stub without it fails on the wiring rather than on
  // the thing this suite is about.
  SiteBaseUrl: { registerDatabase: () => {} },
  ServerCoreServices: { register: () => {} },
  SystemConstants: { TABLE: { META: '_system_meta' }, META_KEY: { DEFAULT_LOCALE: 'default_locale' } },
  SystemRedirectService: { register: () => {} },
  SystemUpdateService: { applyArchive: async () => {} },
  // The nightly copy task is registered at boot like the other scheduled tasks.
  NightlyBackupRun: class { async runIfDue() { return false; } },
  ThemeManager: class { constructor() { return themeManagerInstance; } },
}));

describe('ApiBootstrapService theme manager wiring', () => {
  beforeEach(() => {
    calls.length = 0;
    managerInstance.wired = null;
    process.env.JWT_SECRET = 'test-secret';
    process.env.NODE_ENV = 'test';
  });

  it('hands the theme manager to the plugin manager before any plugin boots', async () => {
    const { ApiBootstrapService } = await import('@api/server/api-bootstrap-service');
    const server = {
      pluginRouter: { use: () => {} },
      initialize: async () => {},
      setupPluginCollectionProxy: () => {},
      start: () => {},
    };

    await new ApiBootstrapService().bootstrap(() => server);

    expect(managerInstance.setThemeManager).toHaveBeenCalledTimes(1);
    expect(managerInstance.wired).toBe(themeManagerInstance);
    expect(calls.indexOf('manager.setThemeManager')).toBeGreaterThan(-1);
    expect(calls.indexOf('manager.setThemeManager')).toBeLessThan(calls.indexOf('manager.discoverPlugins'));
  });
});
