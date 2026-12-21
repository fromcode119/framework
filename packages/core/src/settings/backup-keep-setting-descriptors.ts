import { SettingScope } from '@core/settings/enums/setting-scope.enum';
import { BackupKeepMetaKeys } from '@core/constants/backup-keep-meta-keys.constants';
import { ISystemSettingDescriptor } from '@core/settings/interfaces/system-setting-descriptor.interface';

/**
 * The nightly-copy rows of {@link SystemSettingDescriptors}.
 *
 * The mode is seeded `platform`: a new server makes its own copies from the first night, and one whose
 * copies a program on the server makes (Borg, say) is switched to `server` on the screen, which then
 * reports what that program says it did. `off` is a real answer too, and the screen states it.
 *
 * PLATFORM: one server job backs up the whole deployment. The numbers are SEEDED, so the screen shows a
 * stored value the operator can change — not a default hidden in the job's script. They are the numbers
 * the script ran with before this setting existed, except the monthly one: 3, not 12, because a copy
 * made before an account was deleted still holds that account, and a year of monthly copies kept it for
 * fifteen months.
 */
export class BackupKeepSettingDescriptors {
  static readonly ALL = {
    [BackupKeepMetaKeys.ALL.BACKUP_KEEP_DAILY]: {
      scope: SettingScope.PLATFORM, writable: true, exposed: true, range: { min: 1, max: 120 },
      seed: { value: '14', description: 'Daily server backup copies to keep.', group: 'backups' },
    },
    [BackupKeepMetaKeys.ALL.BACKUP_KEEP_WEEKLY]: {
      scope: SettingScope.PLATFORM, writable: true, exposed: true, range: { min: 0, max: 120 },
      seed: { value: '8', description: 'Weekly server backup copies to keep.', group: 'backups' },
    },
    [BackupKeepMetaKeys.ALL.BACKUP_KEEP_MONTHLY]: {
      scope: SettingScope.PLATFORM, writable: true, exposed: true, range: { min: 0, max: 120 },
      seed: { value: '3', description: 'Monthly server backup copies to keep.', group: 'backups' },
    },
    [BackupKeepMetaKeys.ALL.BACKUP_NIGHTLY_MODE]: {
      scope: SettingScope.PLATFORM, writable: true, exposed: true,
      seed: { value: 'platform', description: 'Who makes the nightly server copies: platform, server or off.', group: 'backups' },
    },
    [BackupKeepMetaKeys.ALL.BACKUP_NIGHTLY_AT]: {
      scope: SettingScope.PLATFORM, writable: true, exposed: true,
      seed: { value: '03:30', description: 'The hour the platform makes its nightly copy (HH:MM, server time).', group: 'backups' },
    },
  } as Record<(typeof BackupKeepMetaKeys.ALL)[keyof typeof BackupKeepMetaKeys.ALL], ISystemSettingDescriptor>;
}
