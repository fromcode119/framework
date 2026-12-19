import { MarketplaceArtifactDigest } from '@core/marketplace/marketplace-artifact-digest';
import { DownloadedArchiveFormat } from '@core/management/downloaded-archive-format';
import fs from 'fs';
import path from 'path';
import * as tar from 'tar';
import { DatabaseFactory, DatabaseConnectionUrls } from '@fromcode119/database';
import { ProjectPaths } from '@core/config/paths';
import { SafeArchive } from '@core/security/safe-archive';
import { ICreateSystemBackupOptions } from '@core/management/interfaces/create-system-backup-options.interface';
import { ICreateSystemBackupResult } from '@core/management/interfaces/create-system-backup-result.interface';
import { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
import { ErasureLedger } from '@core/plugin/services/people/replay/erasure-ledger';
import { BackupArchivePathService } from '@core/management/helpers/backup-archive-path-service';
import { SystemBackupHelper } from '@core/management/helpers/system-backup-helper';

/**
 * Backup Service
 * Handles creating and restoring backups of directories
 * Useful for rollbacks during failed updates or migrations.
 */
export class BackupService {
  private static getBackupsDir(): string {
    return path.resolve(ProjectPaths.getProjectRoot(), 'backups');
  }

  static getBackupsDirectory(subDir?: string): string {
    return subDir ? path.join(this.getBackupsDir(), subDir) : this.getBackupsDir();
  }

  /**
   * Initializes the backups directory
   */
  private static ensureBackupsDir(subDir?: string) {
    const backupsDir = this.getBackupsDir();
    const target = subDir ? path.join(backupsDir, subDir) : backupsDir;
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
    return target;
  }

  /**
   * Creates a backup of a directory
   * @param slug - The slug of the entity (plugin/theme)
   * @param entityPath - The absolute path to the directory
   * @param type - Optional subfolder for organization
   * @returns The path to the created backup file
   */
  static async create(slug: string, entityPath: string, type: BackupSectionKey = BackupSectionKey.PLUGINS): Promise<string> {
    const backupsPath = this.ensureBackupsDir(type.value);
    
    if (!fs.existsSync(entityPath)) {
      throw new Error(`Path does not exist: ${entityPath}`);
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `${slug}-${timestamp}.tar.gz`;
    const backupPath = path.join(backupsPath, backupFileName);

    await tar.create(
      {
        gzip: true,
        file: backupPath,
        cwd: path.dirname(entityPath),
      },
      [path.basename(entityPath)]
    );

    // Optional: Cleanup old backups (keep last 3)
    this.cleanupOld(slug, type.value);

    return backupPath;
  }

  /**
   * Restores from a backup file
   * @param backupPath - The path to the backup file
   * @param targetDir - The directory where it should be extracted
   */
  static async restore(backupPath: string, targetDir: string): Promise<void> {
    if (!fs.existsSync(backupPath)) {
      throw new Error(`Backup file does not exist: ${backupPath}`);
    }

    const extractionDirectory = await BackupArchivePathService.resolveRestoreDirectory(backupPath, targetDir);
    if (!fs.existsSync(extractionDirectory)) {
        fs.mkdirSync(extractionDirectory, { recursive: true });
    }

    // Extraction will overwrite existing files — including the erasure ledger, with an older copy. The
    // erasures made since that backup are put back, so they are applied to the restored data again.
    const ledger = new ErasureLedger();
    const erasures = ledger.read();
    await tar.extract({
      file: backupPath,
      cwd: extractionDirectory,
    });
    ledger.merge(erasures);
  }

  /**
   * Downloads `url` and extracts it into `targetDir`. `verify`: the package and its published checksum,
   * checked before extraction (omitted for an operator-typed URL). `headers`: sent with the download —
   * a marketplace's key travels here, never in the URL.
   */
  static async downloadAndExtract(url: string, targetDir: string, verify?: { label: string; sha256: unknown }, headers: Record<string, string> = {}): Promise<void> {
    this.ensureBackupsDir();

    // Ensure target directory exists
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    try {
      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(`Failed to download: ${response.statusText}`);
      }

      if (!response.body) {
        throw new Error('Response body is empty');
      }

      // Convert Web Stream to Node Stream for tar/zip
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (verify) MarketplaceArtifactDigest.assertMatches(buffer, verify.sha256, verify.label);
      
      // The package's own bytes decide; the address and content-type only hint at a payload that is neither.
      const contentType = response.headers.get('content-type');
      const hintedZip = [url, response.url].some((address) => address.toLowerCase().includes('.zip'))
        || url.includes('/zip/') || contentType === 'application/zip' || contentType === 'application/x-zip-compressed';
      const isZip = DownloadedArchiveFormat.isZip(buffer) || (!DownloadedArchiveFormat.isGzip(buffer) && hintedZip);

      const tempFile = path.join(this.getBackupsDir(), `download-${Date.now()}${isZip ? '.zip' : '.tar.gz'}`);
      fs.writeFileSync(tempFile, buffer);

      // Extract to target
      if (isZip) {
        SafeArchive.extractZip(tempFile, targetDir);
      } else {
        await tar.extract({
          file: tempFile,
          cwd: targetDir,
        });
      }

      try {
        fs.unlinkSync(tempFile);
      } catch (e) {}
    } catch (err) {
      throw new Error(`Download/extraction failed: ${err}`);
    }
  }

  /**
   * Creates a database dump
   * @param warnings collects what the operator has to know: a table left out, or why none was written
   * @returns Path to the dump file
   */
  static async backupDatabase(warnings: string[] = []): Promise<string | null> {
    // The schema owner when the deployment has one: the request role is under row-level security, and a
    // dump taken as it would hold only the rows it may see (or, as pg_dump does, refuse outright).
    const dbUrl = DatabaseConnectionUrls.migration();
    if (!dbUrl) return null;

    const backupsPath = this.ensureBackupsDir('database');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const projectRoot = ProjectPaths.getProjectRoot();

    const backupHandler = DatabaseFactory.createBackupHandler(dbUrl);
    if (!backupHandler) {
      return null;
    }

    return await backupHandler.createBackup(dbUrl, { backupsPath, timestamp, projectRoot, warnings });
  }

  /**
   * Creates a full system backup
   * @returns The path to the created backup file
   */
  static async createSystemBackup(options: ICreateSystemBackupOptions = {}): Promise<string> {
    const result = await this.createSystemBackupBundle(options);
    return result.backupPath;
  }

  static async createSystemBackupBundle(options: ICreateSystemBackupOptions = {}): Promise<ICreateSystemBackupResult> {
    const backupsPath = this.ensureBackupsDir('system');
    const rootDir = ProjectPaths.getProjectRoot();

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `system-${timestamp}.tar.gz`;
    const backupPath = path.join(backupsPath, backupFileName);
    const requestedSections = SystemBackupHelper.resolveRequestedSections(options.sections);

    if (SystemBackupHelper.isDatabaseOnlyRequest(requestedSections)) {
      return await this.createDatabaseOnlyBackup(requestedSections);
    }

    const newest = this.listBackups('system', 'system')[0];
    SystemBackupHelper.assertDiskFits(backupsPath, newest ? fs.statSync(newest.file).size : 0);

    const rootEntries = SystemBackupHelper.collectSystemEntries(rootDir, requestedSections, options.excludePaths);
    const databaseEntry = await this.prepareDatabaseEntry(rootDir, requestedSections, timestamp);
    const toBackup = databaseEntry.tempDbFile ? [...rootEntries, databaseEntry.tempDbFile] : rootEntries;
    const includedSections = SystemBackupHelper.resolveIncludedSections(requestedSections, rootEntries, databaseEntry.tempDbFile);

    if (!toBackup.length) {
      throw new Error('Select at least one backup section that is available in this workspace.');
    }

    let unreadable: string[] = [];
    try {
      unreadable = await SystemBackupHelper.writeArchive(rootDir, backupPath, toBackup, options.excludePaths);
    } finally {
      SystemBackupHelper.cleanupTemporaryDatabaseEntry(rootDir, databaseEntry.tempDbFile);
    }

    this.cleanupOld('system', 'system', SystemBackupHelper.keepCount());

    return {
      backupPath,
      requestedSections,
      includedSections,
      warnings: [...databaseEntry.warnings, ...SystemBackupHelper.unreadableWarnings(unreadable), ...SystemBackupHelper.lowDiskWarning(backupsPath)],
    };
  }

  private static async createDatabaseOnlyBackup(requestedSections: BackupSectionKey[]): Promise<ICreateSystemBackupResult> {
    const warnings: string[] = [];
    const backupPath = await this.backupDatabase(warnings);
    if (!backupPath || !fs.existsSync(backupPath)) {
      throw new Error(warnings[0] || 'Database backup was requested, but no database snapshot is available in this environment.');
    }

    SystemBackupHelper.cleanupDatabaseOld(this.getBackupsDirectory('database'), SystemBackupHelper.keepCount());

    return {
      backupPath,
      requestedSections,
      includedSections: [BackupSectionKey.DATABASE],
      warnings,
    };
  }

  private static async prepareDatabaseEntry(
    rootDir: string,
    requestedSections: BackupSectionKey[],
    timestamp: string,
  ): Promise<{ tempDbFile: string | null; warnings: string[] }> {
    if (!requestedSections.includes(BackupSectionKey.DATABASE)) {
      return { tempDbFile: null, warnings: [] };
    }

    const warnings: string[] = [];
    const dbDumpPath = await this.backupDatabase(warnings);
    if (!dbDumpPath || !fs.existsSync(dbDumpPath)) {
      // No database configured is a backup of files only. A database that was there and not dumped is a
      // failed backup: an archive without it must never be reported as successful.
      if (!DatabaseConnectionUrls.migration()) {
        return { tempDbFile: null, warnings: ['Database backup was requested, but no database is configured in this environment.'] };
      }
      throw new Error(warnings[0] || 'The database was not backed up: no dump was written.');
    }

    const tempDbFile = SystemBackupHelper.databaseArchiveEntry(rootDir, dbDumpPath, timestamp);
    SystemBackupHelper.cleanupDatabaseOld(this.getBackupsDirectory('database'), SystemBackupHelper.keepCount());
    return { tempDbFile, warnings };
  }

  /**
   * The backups of exactly `slug`, newest first. A backup is `<slug>-<ISO timestamp>.tar.gz`, so a bare
   * prefix match took `finance-payment-stripe-…` for a backup of `finance`, and cleaning up after one
   * plugin deleted another's backups.
   */
  static listBackups(slug: string, type: string): { file: string; time: number }[] {
    const dir = path.join(this.getBackupsDir(), type);
    if (!fs.existsSync(dir)) return [];
    const own = new RegExp(`^${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{4}-\\d{2}-\\d{2}T[\\d-]+Z\\.tar\\.gz$`);
    return fs.readdirSync(dir)
      .filter((name) => own.test(name))
      .map((name) => ({ file: path.join(dir, name), time: fs.statSync(path.join(dir, name)).mtime.getTime() }))
      .sort((a, b) => b.time - a.time);
  }

  /** Keeps the newest `keep` backups of `slug` and removes the rest. */
  private static cleanupOld(slug: string, type: string, keep: number = 3) {
    for (const old of this.listBackups(slug, type).slice(keep)) {
      try {
        fs.unlinkSync(old.file);
      } catch {
        // A backup that cannot be removed now is removed by the next one.
      }
    }
  }

}