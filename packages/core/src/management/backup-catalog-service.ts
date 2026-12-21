import fs from 'fs';
import path from 'path';
import { ProjectPaths } from '@core/config/paths';
import { SystemConstants } from '@core/constants/system.constants';
import { BackupService } from '@core/management/backup-service';
import { BackupOperationError } from '@core/management/backup-operation-error';
import { BackupCatalogRootKind } from '@core/management/enums/backup-catalog-root-kind.enum';
import { BackupCatalogGroupKey } from '@core/management/enums/backup-catalog-group-key.enum';
import { IBackupCatalogItem } from '@core/management/interfaces/backup-catalog-item.interface';
import { IBackupCatalogResolvedItem } from '@core/management/interfaces/backup-catalog-resolved-item.interface';
import { IBackupCatalogGroup } from '@core/management/interfaces/backup-catalog-group.interface';
import { NightlyBackupStore } from '@core/management/nightly/nightly-backup-store';

export class BackupCatalogService {
  private static readonly GROUP_LABELS: Record<string, string> = {
    system: 'System',
    plugins: 'Plugins',
    themes: 'Themes',
    database: 'Database',
    transfer: 'Site Transfer',
    tenants: 'Sites',
    nightly: 'Nightly copies',
  };

  async listBackupGroups(includeTransferArtifacts: boolean = false): Promise<IBackupCatalogGroup[]> {
    const items = await this.listItems(includeTransferArtifacts);
    const groups = new Map<BackupCatalogGroupKey, IBackupCatalogItem[]>();

    for (const item of items) {
      const existingItems = groups.get(item.group) || [];
      existingItems.push(item);
      groups.set(item.group, existingItems);
    }

    return Array.from(groups.entries())
      .map(([key, groupItems]) => ({
        key,
        label: BackupCatalogService.GROUP_LABELS[key.value],
        items: groupItems.sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt)),
      }))
      .sort((left, right) => this.groupPriority(left.key) - this.groupPriority(right.key));
  }

  async resolveById(id: string): Promise<IBackupCatalogResolvedItem> {
    const decodedValue = this.decodeId(id);
    const separatorIndex = decodedValue.indexOf(':');
    if (separatorIndex <= 0) {
      throw new BackupOperationError(400, 'Invalid backup identifier.');
    }

    const rootKind = BackupCatalogRootKind.resolve(decodedValue.slice(0, separatorIndex));
    const relativePath = decodedValue.slice(separatorIndex + 1);
    const baseDirectory = this.getRootDirectory(rootKind);
    const absolutePath = this.resolveSafePath(baseDirectory, relativePath);
    const nightly = rootKind === BackupCatalogRootKind.BACKUPS ? this.nightlyItem(relativePath) : null;
    if (nightly) return nightly;
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      throw new BackupOperationError(404, 'Backup archive was not found.');
    }

    return this.createResolvedItem(rootKind, baseDirectory, absolutePath);
  }

  resolveByPath(absolutePath: string, rootKind: BackupCatalogRootKind = BackupCatalogRootKind.BACKUPS): IBackupCatalogResolvedItem {
    const baseDirectory = this.getRootDirectory(rootKind);
    const resolvedPath = this.resolveSafePath(baseDirectory, path.relative(baseDirectory, absolutePath));
    return this.createResolvedItem(rootKind, baseDirectory, resolvedPath);
  }

  private async listItems(includeTransferArtifacts: boolean): Promise<IBackupCatalogResolvedItem[]> {
    const backupItems = this.collectItems(this.getRootDirectory(BackupCatalogRootKind.BACKUPS), BackupCatalogRootKind.BACKUPS);
    const transferItems = includeTransferArtifacts
      ? this.collectItems(this.getRootDirectory(BackupCatalogRootKind.SITE_TRANSFER), BackupCatalogRootKind.SITE_TRANSFER)
      : [];

    const nightlyItems = new NightlyBackupStore().list()
      .map((snapshot) => this.nightlyItem(`${NightlyBackupStore.SUBDIR}/${snapshot.name}`))
      .filter((item): item is IBackupCatalogResolvedItem => item !== null);

    return [...backupItems, ...nightlyItems, ...transferItems].sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt));
  }

  private collectItems(baseDirectory: string, rootKind: BackupCatalogRootKind): IBackupCatalogResolvedItem[] {
    if (!fs.existsSync(baseDirectory) || !fs.statSync(baseDirectory).isDirectory()) {
      return [];
    }

    const filePaths: string[] = [];
    this.walkDirectory(baseDirectory, filePaths);

    return filePaths
      .filter((filePath) => this.isSupportedBackupFile(filePath, rootKind))
      .map((filePath) => this.createResolvedItem(rootKind, baseDirectory, filePath));
  }

  /**
   * A finished nightly copy as a catalog entry, or `null` when `relativePath` is not one. Its size is
   * everything it holds; on disk it takes less, as unchanged files are shared with the copy before.
   */
  private nightlyItem(relativePath: string): IBackupCatalogResolvedItem | null {
    const [subdir, name, ...rest] = relativePath.replace(/\\/g, '/').split('/');
    if (subdir !== NightlyBackupStore.SUBDIR || !name || rest.length) return null;
    const snapshot = new NightlyBackupStore().read(name);
    if (!snapshot) return null;
    return {
      id: this.encodeId(BackupCatalogRootKind.BACKUPS, `${NightlyBackupStore.SUBDIR}/${name}`),
      filename: `nightly-${name}.tar.gz`,
      displayName: `Nightly copy ${name}`,
      group: BackupCatalogGroupKey.NIGHTLY,
      rootKind: BackupCatalogRootKind.BACKUPS,
      scopeSlug: null,
      sizeBytes: snapshot.manifest.totalBytes,
      modifiedAt: snapshot.manifest.createdAt,
      absolutePath: snapshot.path,
      relativePath: `${NightlyBackupStore.SUBDIR}/${name}`,
    };
  }

  private createResolvedItem(
    rootKind: BackupCatalogRootKind,
    baseDirectory: string,
    absolutePath: string,
  ): IBackupCatalogResolvedItem {
    const stats = fs.statSync(absolutePath);
    const relativePath = path.relative(baseDirectory, absolutePath).replace(/\\/g, '/');
    const filename = path.basename(absolutePath);
    const group = this.resolveGroup(rootKind, relativePath);
    const scopeSlug = this.resolveScopeSlug(group, filename);

    return {
      id: this.encodeId(rootKind, relativePath),
      filename,
      displayName: this.resolveDisplayName(group, filename, scopeSlug),
      group,
      rootKind,
      scopeSlug,
      sizeBytes: stats.size,
      modifiedAt: stats.mtime.toISOString(),
      absolutePath,
      relativePath,
    };
  }

  private resolveGroup(rootKind: BackupCatalogRootKind, relativePath: string): BackupCatalogGroupKey {
    if (rootKind === BackupCatalogRootKind.SITE_TRANSFER) {
      return BackupCatalogGroupKey.TRANSFER;
    }

    const normalizedPath = relativePath.replace(/\\/g, '/');
    if (normalizedPath.startsWith('system/')) return BackupCatalogGroupKey.SYSTEM;
    if (normalizedPath.startsWith('plugins/')) return BackupCatalogGroupKey.PLUGINS;
    if (normalizedPath.startsWith('themes/')) return BackupCatalogGroupKey.THEMES;
    if (normalizedPath.startsWith('database/')) return BackupCatalogGroupKey.DATABASE;
    if (normalizedPath.startsWith(`${SystemConstants.BACKUPS.TENANTS_SUBDIR}/`)) return BackupCatalogGroupKey.TENANTS;
    return BackupCatalogGroupKey.SYSTEM;
  }

  private resolveScopeSlug(group: BackupCatalogGroupKey, filename: string): string | null {
    if (group === BackupCatalogGroupKey.TENANTS) {
      const tenant = filename.match(/^tenant-([a-z0-9][a-z0-9-]*?)-\d{4}-\d{2}-\d{2}T/i);
      return tenant ? String(tenant[1]).toLowerCase() : null;
    }
    if (group !== BackupCatalogGroupKey.PLUGINS && group !== BackupCatalogGroupKey.THEMES) {
      return null;
    }

    const match = filename.match(/^([a-z0-9][a-z0-9-_]*?)-\d{4}-\d{2}-\d{2}/i);
    return match ? String(match[1] || '').toLowerCase() : null;
  }

  private resolveDisplayName(group: BackupCatalogGroupKey, filename: string, scopeSlug: string | null): string {
    if (group === BackupCatalogGroupKey.PLUGINS && scopeSlug) {
      return `Plugin ${scopeSlug}`;
    }
    if (group === BackupCatalogGroupKey.THEMES && scopeSlug) {
      return `Theme ${scopeSlug}`;
    }
    if (group === BackupCatalogGroupKey.TENANTS) {
      return scopeSlug ? `Site ${scopeSlug}` : 'Site export';
    }
    if (group === BackupCatalogGroupKey.DATABASE) {
      return 'Database backup';
    }
    if (group === BackupCatalogGroupKey.TRANSFER) {
      return filename;
    }
    return 'System backup';
  }

  private isSupportedBackupFile(filePath: string, rootKind: BackupCatalogRootKind): boolean {
    const normalizedPath = filePath.replace(/\\/g, '/');
    if (rootKind === BackupCatalogRootKind.SITE_TRANSFER) {
      return normalizedPath.endsWith('/site-snapshot.tar.gz');
    }

    return normalizedPath.endsWith('.tar.gz') || normalizedPath.endsWith('.sql') || normalizedPath.endsWith('.sql.gz') || normalizedPath.endsWith('.db');
  }

  private walkDirectory(directoryPath: string, results: string[]): void {
    const entries = fs.readdirSync(directoryPath, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(directoryPath, entry.name);
      // The nightly copies are folders of a site's own files, listed one entry per copy (`nightlyItem`).
      if (entry.isDirectory() && entryPath === path.join(BackupService.getBackupsDirectory(), NightlyBackupStore.SUBDIR)) continue;
      if (entry.isDirectory()) {
        this.walkDirectory(entryPath, results);
        continue;
      }
      if (entry.isFile()) {
        results.push(entryPath);
      }
    }
  }

  private getRootDirectory(rootKind: BackupCatalogRootKind): string {
    if (rootKind === BackupCatalogRootKind.SITE_TRANSFER) {
      return ProjectPaths.getRepositoryArtifactsDir('site-transfer');
    }
    return BackupService.getBackupsDirectory();
  }

  private resolveSafePath(baseDirectory: string, relativePath: string): string {
    const resolvedPath = path.resolve(baseDirectory, relativePath);
    const normalizedBaseDirectory = this.normalizeExistingPath(baseDirectory);
    const normalizedResolvedPath = this.normalizeExistingPath(resolvedPath);
    if (!normalizedResolvedPath.startsWith(`${normalizedBaseDirectory}${path.sep}`) && normalizedResolvedPath !== normalizedBaseDirectory) {
      throw new BackupOperationError(400, 'Resolved backup path escapes the allowed directory.');
    }
    return resolvedPath;
  }

  private normalizeExistingPath(filePath: string): string {
    try {
      return fs.realpathSync.native(filePath);
    } catch {
      return path.resolve(filePath);
    }
  }

  private encodeId(rootKind: BackupCatalogRootKind, relativePath: string): string {
    return Buffer.from(`${rootKind}:${relativePath}`, 'utf8').toString('base64url');
  }

  private decodeId(id: string): string {
    try {
      return Buffer.from(id, 'base64url').toString('utf8');
    } catch {
      throw new BackupOperationError(400, 'Invalid backup identifier encoding.');
    }
  }

  private groupPriority(key: BackupCatalogGroupKey): number {
    return ['nightly', 'system', 'tenants', 'plugins', 'themes', 'database', 'transfer'].indexOf(key.value);
  }
}