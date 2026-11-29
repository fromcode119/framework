import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BackupService } from '@core/management/backup-service';
import { PluginReleaseRollback } from '@core/plugin/services/installation/plugin-release-rollback';
import { PluginDiscoveryCoordinatorService } from '@core/plugin/services/installation/plugin-discovery-coordinator-service';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

const logger: any = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

describe('PluginReleaseRollback', () => {
  let root = '';
  let pluginDir = '';

  const writeVersion = (version: string): void => {
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'manifest.json'), JSON.stringify({ slug: 'shop', version }));
    fs.writeFileSync(path.join(pluginDir, 'index.js'), `module.exports = '${version}';`);
  };
  const versionOnDisk = (): string => JSON.parse(fs.readFileSync(path.join(pluginDir, 'manifest.json'), 'utf8')).version;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'release-rollback-'));
    pluginDir = path.join(root, 'plugins', 'shop');
    vi.spyOn(BackupService as any, 'getBackupsDir').mockReturnValue(path.join(root, 'backups'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  /** v0.1.1 started cleanly, the update backed it up, and v0.1.2 is now on disk. */
  const updated = async (): Promise<void> => {
    writeVersion('0.1.1');
    PluginReleaseRollback.recordStarted('shop', '0.1.1');
    await BackupService.create('shop', pluginDir);
    writeVersion('0.1.2');
  };

  it('puts back the version that last started when the new one cannot start, and remembers the failed one', async () => {
    await updated();
    const restored = await new PluginReleaseRollback(logger).restorePrevious('shop', '0.1.2', pluginDir);
    expect(restored).toBe('0.1.1');
    expect(versionOnDisk()).toBe('0.1.1');
    expect(PluginReleaseRollback.isRejected('shop', '0.1.2')).toBe(true);
    expect(PluginReleaseRollback.isRejected('shop', '0.1.3')).toBe(false);
  });

  it('never downgrades a plugin that failed without being updated', async () => {
    await updated();
    PluginReleaseRollback.recordStarted('shop', '0.1.2');
    expect(await new PluginReleaseRollback(logger).restorePrevious('shop', '0.1.2', pluginDir)).toBeNull();
    expect(versionOnDisk()).toBe('0.1.2');
  });

  it('does nothing without a backup to go back to', async () => {
    writeVersion('0.1.2');
    expect(await new PluginReleaseRollback(logger).restorePrevious('shop', '0.1.2', pluginDir)).toBeNull();
  });

  describe('at boot', () => {
    const manifest = (version: string) => ({ slug: 'shop', version });
    const coordinatorWith = (register: any, restorePrevious: any) => {
      const plugins = new Map<string, any>();
      const registry: any = {
        loadInstalledPluginsState: vi.fn(async () => ({ shop: { state: PluginState.ACTIVE, approvedCapabilities: ['email'], version: '0.1.2' } })),
        savePluginState: vi.fn(async () => undefined),
        writeLog: vi.fn(async () => undefined),
      };
      const discovery: any = {
        discoverPlugins: vi.fn(async (_p: any, _s: any, only?: string) => ({
          discovered: [{ plugin: { manifest: manifest(only ? '0.1.1' : '0.1.2') }, path: '/plugins/shop' }],
          errored: [],
        })),
        resolveDependencies: (list: any[]) => list,
        releaseLoaded: vi.fn(async () => undefined),
      };
      const notify = vi.fn(async () => undefined);
      const lifecycle: any = { register, approval: { notify }, materializeDefaultPagesFinalPass: vi.fn(), reportBootPluginHealth: vi.fn() };
      const coordinator = new PluginDiscoveryCoordinatorService(
        logger, plugins, registry, discovery, { coordinate: vi.fn() } as any, lifecycle, { adopt: vi.fn() } as any,
        { restorePrevious } as any,
      );
      return { coordinator, plugins, registry, notify, discovery };
    };

    beforeEach(() => vi.spyOn(PluginReleaseRollback, 'recordStarted').mockImplementation(() => undefined));

    it('registers the previous version in the same pass and tells the admins', async () => {
      const register = vi.fn()
        .mockRejectedValueOnce(new Error('Security Violation: Missing "email" capability.'))
        .mockResolvedValueOnce(undefined);
      const { coordinator, registry, notify, discovery } = coordinatorWith(register, vi.fn(async () => '0.1.1'));
      await coordinator.discoverPlugins();
      expect(register).toHaveBeenCalledTimes(2);
      expect(register.mock.calls[1][0].manifest.version).toBe('0.1.1');
      expect(discovery.discoverPlugins).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), 'shop');
      expect(registry.savePluginState).toHaveBeenCalledWith('shop', PluginState.ACTIVE, undefined, '0.1.1');
      expect(discovery.releaseLoaded).toHaveBeenCalledWith('shop');
      expect(notify).toHaveBeenCalledWith(PluginReleaseRollback.TEMPLATE, expect.objectContaining({ slug: 'shop', failedVersion: '0.1.2', previousVersion: '0.1.1' }));
    });

    it('keeps the approval on a plugin that could not be rolled back, so it is never held as unapproved', async () => {
      const { coordinator, plugins } = coordinatorWith(vi.fn().mockRejectedValue(new Error('boom')), vi.fn(async () => null));
      await coordinator.discoverPlugins();
      expect(plugins.get('shop')).toEqual(expect.objectContaining({ state: PluginState.ERROR, approvedCapabilities: ['email'] }));
    });
  });
});
