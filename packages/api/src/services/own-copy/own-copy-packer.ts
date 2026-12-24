import { randomBytes } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  CoercionUtils, IOwnCopyOrder, IOwnCopyPacker, OwnCopyContents, PluginManager, PluginTenantStateService, ProjectPaths,
  SystemConstants, SystemUpdateService, TenantThemeAccess, ThemeManager,
} from '@fromcode119/core';
import { ArchiveWriter } from '@fromcode119/extension-builder';
import { OwnCopyFolder } from '@api/services/own-copy/own-copy-folder';
import { OwnCopyStage } from '@api/services/own-copy/own-copy-stage';
import { OwnCopyText } from '@api/services/own-copy/own-copy-text';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';

/**
 * Builds the file a sold site is taken away with: everything a bare server needs to run it, and how.
 *
 * The site's data goes in as the same archive a site is moved between platforms with, its stored credentials
 * sealed with a passphrase made for this package. The package of an update holds the extensions and the
 * new key only, and is unpacked over the first one.
 */
export class OwnCopyPacker implements IOwnCopyPacker {
  private static readonly ACTOR = { service: 'own-copy' };

  constructor(private readonly manager: PluginManager, private readonly themeManager: ThemeManager, private readonly sites: TenantAdminService) {}

  async pack(workspaceId: string, order: IOwnCopyOrder): Promise<{ file: string; bytes: number }> {
    const { db } = this.manager;
    const row = await db.findOne(SystemConstants.TABLE.TENANTS, { id: workspaceId });
    if (!row) throw new Error(`There is no workspace "${workspaceId}".`);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'own-copy-'));
    try {
      const folder = order.host;
      const root = path.join(scratch, folder);
      const stage = new OwnCopyStage(root);
      const plugins = await this.extensions(stage, workspaceId, CoercionUtils.toString(row.appearance), order);
      const name = `${folder}-${order.updatesOnly ? 'update-' : ''}${new Date().toISOString().replace(/[:.]/g, '-')}.tar.gz`;
      const file = OwnCopyFolder.file(workspaceId, name);
      const version = `v${SystemUpdateService.installedVersion()}`;
      const siteName = await this.siteName(workspaceId) || order.host;
      const words = { siteName, underline: '='.repeat(siteName.length + 22), host: order.host, version, file: name, folder };
      stage.file('data/licences/site.lic', `${order.licence}\n`);
      if (order.updatesOnly) stage.file('README-UPDATE.txt', OwnCopyText.render('en/readme-updates.txt', words));
      else await this.site(stage, root, workspaceId, plugins, words);
      await new ArchiveWriter().writeTarGz(scratch, file);
      fs.chmodSync(file, 0o600);
      return { file: name, bytes: fs.statSync(file).size };
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }

  remove(workspaceId: string, file: string): void {
    fs.rmSync(OwnCopyFolder.file(workspaceId, file), { force: true });
  }

  private async extensions(stage: OwnCopyStage, workspaceId: string, kindAppearance: string, order: IOwnCopyOrder): Promise<string[]> {
    const { db } = this.manager;
    const plugins: string[] = [];
    for (const slug of await new PluginTenantStateService(db).listEnabled(workspaceId)) {
      const plugin = this.manager.plugins.get(slug);
      if (!plugin || plugin.manifest.bundled) continue;
      await stage.plugin(plugin, order);
      plugins.push(slug);
    }
    const { activeSlug } = await TenantThemeAccess.choiceForAsync(workspaceId);
    if (activeSlug) stage.theme(activeSlug, this.themeManager.getThemeDirectory(activeSlug));
    for (const appearance of new Set([kindAppearance, await this.meta(workspaceId, SystemConstants.META_KEY.ADMIN_APPEARANCE)])) {
      // Only one that is installed here: the setting is the site's to write, so it is matched, never used as a path.
      const installed = fs.readdirSync(ProjectPaths.getAppearancesDir(), { withFileTypes: true }).find((entry) => entry.name === appearance && !entry.isFile());
      if (installed) stage.appearance(installed.name, path.join(ProjectPaths.getAppearancesDir(), installed.name));
    }
    return plugins;
  }

  private async site(stage: OwnCopyStage, root: string, workspaceId: string, plugins: string[], words: Record<string, string>): Promise<void> {
    stage.folders('appearance', 'plugins/tenants', 'data/internal', 'data/plugins/tenants', 'backups', 'public/uploads', 'storage/private');
    stage.deployment(path.join(ProjectPaths.getProjectRoot(), 'deploy'), OwnCopyText.render('env.txt', words));
    const passphrase = randomBytes(24).toString('base64url');
    const { archivePath } = await this.sites.exportTenant(workspaceId, OwnCopyPacker.ACTOR, passphrase);
    const archive = path.join(SystemConstants.BACKUPS.TENANTS_SUBDIR, path.basename(archivePath));
    fs.mkdirSync(path.join(root, 'backups', SystemConstants.BACKUPS.TENANTS_SUBDIR), { recursive: true });
    fs.copyFileSync(archivePath, path.join(root, 'backups', archive));
    fs.rmSync(archivePath, { force: true });
    OwnCopyContents.write({ plugins, host: words.host, archive, passphrase }, root);
    stage.file('README.txt', OwnCopyText.render('en/readme.txt', words));
  }

  private async siteName(workspaceId: string): Promise<string> {
    return this.meta(workspaceId, SystemConstants.META_KEY.SITE_NAME);
  }

  private async meta(workspaceId: string, key: string): Promise<string> {
    const row = await this.manager.db.withTenant(workspaceId, () => this.manager.db.findOne(SystemConstants.TABLE.META, { key }));
    return CoercionUtils.toString((row as { value?: unknown } | null)?.value).trim();
  }
}
