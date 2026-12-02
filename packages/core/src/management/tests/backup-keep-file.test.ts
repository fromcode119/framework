import { afterEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BackupKeepFile } from '@core/management/backup-keep-file';
import { BackupKeepValues } from '@core/management/backup-keep-values';
import { SystemSettingRegistry } from '@core/settings/system-setting-registry';
import { SystemConstants } from '@core/constants/system.constants';

describe('the files between the backup settings and the backup job', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-keep-'));
  afterEach(() => { fs.rmSync(directory, { recursive: true, force: true }); fs.mkdirSync(directory, { recursive: true }); });

  const stored = (daily: string, weekly: string, monthly: string) => (key: string) => ({
    backup_keep_daily: daily, backup_keep_weekly: weekly, backup_keep_monthly: monthly,
  } as Record<string, string>)[key];

  it('writes the stored numbers for the job to read', () => {
    const result = BackupKeepFile.syncFromSettings(stored('14', '8', '3'), directory);

    expect(result).toEqual({ written: true });
    expect(JSON.parse(fs.readFileSync(path.join(directory, 'backup-retention.json'), 'utf8'))).toMatchObject({ keepDaily: 14, keepWeekly: 8, keepMonthly: 3 });
  });

  it('leaves the file alone when nothing changed, and rewrites it when a number did', () => {
    BackupKeepFile.syncFromSettings(stored('14', '8', '3'), directory);
    const first = fs.statSync(path.join(directory, 'backup-retention.json')).mtimeMs;

    expect(BackupKeepFile.syncFromSettings(stored('14', '8', '3'), directory).written).toBe(false);
    expect(fs.statSync(path.join(directory, 'backup-retention.json')).mtimeMs).toBe(first);
    expect(BackupKeepFile.syncFromSettings(stored('14', '8', '2'), directory).written).toBe(true);
    expect(new BackupKeepFile(directory).readRequest()).toEqual(new BackupKeepValues(14, 8, 2));
  });

  it('writes nothing while a setting is missing or not a whole number — no number is invented', () => {
    expect(BackupKeepFile.syncFromSettings(stored('14', '', '3'), directory).written).toBe(false);
    expect(BackupKeepFile.syncFromSettings(stored('14', '8', 'three'), directory).written).toBe(false);
    expect(BackupKeepFile.syncFromSettings(stored('14', '8', '-1'), directory).written).toBe(false);
    expect(fs.existsSync(path.join(directory, 'backup-retention.json'))).toBe(false);
  });

  it('reports a write that failed instead of throwing', () => {
    const blocker = path.join(directory, 'file');
    fs.writeFileSync(blocker, '');

    const result = BackupKeepFile.syncFromSettings(stored('14', '8', '3'), path.join(blocker, 'data'));

    expect(result.written).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('shows what the job reported, and nothing when it never did or the file is not a receipt', () => {
    const file = new BackupKeepFile(directory);
    expect(file.readReceipt()).toBeNull();

    fs.writeFileSync(file.receiptPath, 'not json');
    expect(file.readReceipt()).toBeNull();

    fs.writeFileSync(file.receiptPath, JSON.stringify({ readAt: '2026-12-02T03:30:00Z', keepDaily: 14, keepWeekly: 8, keepMonthly: 3 }));
    expect(file.readReceipt()).toMatchObject({ readAt: '2026-12-02T03:30:00Z', applied: { daily: 14, weekly: 8, monthly: 3 } });

    fs.writeFileSync(file.receiptPath, JSON.stringify({ readAt: 'yesterday', keepDaily: 14, keepWeekly: 8, keepMonthly: 3 }));
    expect(file.readReceipt()).toBeNull();
  });

  it('declares the three settings as platform, writable, seeded, and bounded', () => {
    for (const [key, seed] of [['backup_keep_daily', '14'], ['backup_keep_weekly', '8'], ['backup_keep_monthly', '3']]) {
      expect(SystemSettingRegistry.isPlatform(key as never)).toBe(true);
      expect(SystemSettingRegistry.isWritable(key)).toBe(true);
      expect(SystemSettingRegistry.seedDefaults().find((row) => row.key === key)?.value).toBe(seed);
      expect(Object.values(SystemConstants.META_KEY)).toContain(key);
    }
    expect(SystemSettingRegistry.rangeViolations({ backup_keep_daily: '0' })).toHaveLength(1);
    expect(SystemSettingRegistry.rangeViolations({ backup_keep_monthly: '0', backup_keep_weekly: '0' })).toHaveLength(0);
    expect(SystemSettingRegistry.rangeViolations({ backup_keep_monthly: '121' })).toHaveLength(1);
  });
});
