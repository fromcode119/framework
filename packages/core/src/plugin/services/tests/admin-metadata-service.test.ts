import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { AppPathConstants } from '@core/constants/app-path.constants';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { AdminMetadataService } from '@core/plugin/services/admin/admin-metadata-service';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginRegistryHealth } from '@core/plugin/services/enums/plugin-registry-health.enum';
import { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';

describe('AdminMetadataService', () => {
  const service = new AdminMetadataService();

  it('emits system-owned users and settings secondary items with deterministic order and source paths', () => {
    const result = service.getAdminMetadata([], new Map(), {}, []);
    const systemItems = result.secondaryPanel.itemsByContext['org.fromcode:system'] || [];
    const userItems = systemItems.filter((item) => item.sourcePaths.includes(AppPathConstants.ADMIN.USERS.ROOT));
    const settingsItems = systemItems.filter((item) => item.sourcePaths.includes(AppPathConstants.ADMIN.SETTINGS.ROOT));

    expect(result.secondaryPanel.contexts['org.fromcode:system']).toBeDefined();
    // People leads: inside a site it is the list of everyone, and the accounts list is withheld there.
    expect(userItems.map((item) => item.id)).toEqual(['people', 'users-list', 'person-fields', 'roles', 'permissions']);
    expect(userItems.map((item) => item.label)).toEqual(['People', 'Users List', 'Person fields', 'Roles', 'Permissions']);
    expect(userItems.every((item) => item.sourcePaths.every((path) => path === AppPathConstants.ADMIN.USERS.ROOT))).toBe(true);
    expect(settingsItems.map((item) => item.id)).toEqual([
      'general',
      'framework',
      'integrations',
      'localization',
      'appearance',
      'routing',
      'redirects',
      'who-sees-what',
      'security',
      'personal-data',
      'infrastructure',
      'backups',
      'updates',
    ]);
    expect(settingsItems.map((item) => item.label)).toEqual([
      'General',
      'Framework',
      'Integrations',
      'Localization',
      'Appearance',
      'Routing',
      'Redirects',
      'Who sees what',
      'Security',
      'Personal data',
      'Infrastructure',
      'Backups',
      'Updates',
    ]);
    expect(settingsItems.every((item) => item.sourcePaths.every((path) => path === AppPathConstants.ADMIN.SETTINGS.ROOT))).toBe(true);
  });

  it('keeps plugin secondary items while adding system-owned metadata and emits a single settings primary item', () => {
    const analyticsPlugin = {
      instanceId: 'alpha-1',
      state: PluginState.ACTIVE,
      manifest: {
        slug: 'alpha',
        namespace: 'org.fromcode',
        name: 'Alpha',
        version: '1.0.0',
        category: 'alpha',
        admin: {
          secondaryPanel: {
            items: [
              {
                id: 'overview',
                label: 'Overview',
                path: '/plugins/alpha/overview',
                sourcePaths: ['/plugins/alpha'],
                scope: 'self',
                priority: 10,
              },
            ],
          },
        },
      },
    } as ILoadedPlugin;

    const result = service.getAdminMetadata([analyticsPlugin], new Map(), {}, []);
    const alphaItems = result.secondaryPanel.itemsByContext['org.fromcode:alpha'] || [];
    const settingsItems = result.menu.filter((item: any) => item.path === AppPathConstants.ADMIN.SETTINGS.ROOT);
    const usersItem = result.menu.find((item: any) => item.path === AppPathConstants.ADMIN.USERS.ROOT);

    expect(alphaItems.map((item) => item.id)).toEqual(['overview']);
    expect(alphaItems[0]?.sourcePaths).toEqual(['/plugins/alpha']);
    expect(settingsItems).toHaveLength(1);
    expect(settingsItems[0]?.label).toBe('Settings');
    expect(usersItem?.children).toBeUndefined();
  });

  it('adds a file version query to plugin ui asset urls', () => {
    const pluginRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fromcode-admin-metadata-'));
    const uiRoot = path.join(pluginRoot, 'src', 'ui');
    fs.mkdirSync(uiRoot, { recursive: true });

    const bundlePath = path.join(uiRoot, 'bundle.js');
    const cssPath = path.join(uiRoot, 'theme.css');
    fs.writeFileSync(bundlePath, 'console.log("bundle");');
    fs.writeFileSync(cssPath, 'body { color: black; }');

    const plugin = {
      instanceId: 'alpha-1',
      state: PluginState.ACTIVE,
      path: pluginRoot,
      manifest: {
        slug: 'alpha',
        namespace: 'org.fromcode',
        name: 'Alpha',
        version: '1.0.0',
        category: 'content',
        admin: {},
        ui: {
          entry: 'bundle.js',
          css: ['theme.css'],
        },
      },
    } as ILoadedPlugin;

    const result = service.getAdminMetadata([plugin], new Map(), {}, []);
    const metadata = result.plugins[0]?.ui;

    expect(metadata?.entryUrl).toMatch(/^\/plugins\/alpha\/ui\/bundle\.js\?v=\d+$/);
    expect(metadata?.cssUrls).toHaveLength(1);
    expect(metadata?.cssUrls?.[0]).toMatch(/^\/plugins\/alpha\/ui\/theme\.css\?v=\d+$/);

    fs.rmSync(pluginRoot, { recursive: true, force: true });
  });
});