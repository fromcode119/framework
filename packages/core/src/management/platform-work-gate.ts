import { SystemConstants } from '@core/constants/system.constants';
import { Logger } from '@core/logging';
import { PlatformWork } from '@core/management/enums/platform-work.enum';
import { PlatformMetaStore } from '@core/management/platform-meta-store';
import { PlatformSettingsService } from '@core/management/platform-settings-service';
import { PlatformUpdateActivity } from '@core/management/platform-update-activity';
import { PlatformUpdatingError } from '@core/management/platform-updating-error';
import { SystemUpdateService } from '@core/management/system-update-service';

/**
 * Keeps a platform update and a plugin install from running at the same time.
 *
 * The update replaces the api, and the api is what installs plugins: together, an install is cut off with
 * some files replaced and its migrations half-run. Each side therefore says in the database that it is at
 * work and asks about the other before it starts. The database, because the asker can be another api
 * process, or the new api of an update that runs beside the old one.
 */
export class PlatformWorkGate {
  private static readonly HEARTBEAT_MS = 30 * 1000;
  /** Work that has said nothing for this long belongs to a process that died in the middle of it. */
  private static readonly SILENT_AFTER_MS = 2 * 60 * 1000;
  private static readonly logger = new Logger({ namespace: 'platform-work' });
  /** This process's installs at work; the mark is taken away by the last of them. */
  private static installs = 0;

  /** Runs a plugin install as work an update waits for. Refused while the platform is being updated. */
  static async whileInstallingPlugins<T>(db: unknown, install: () => Promise<T>): Promise<T> {
    if (await PlatformWorkGate.platformUpdating()) throw new PlatformUpdatingError();
    return PlatformWorkGate.marked(db, PlatformWork.PLUGINS, async () => {
      // Asked again once the mark is set: an update that did not see the mark is seen by this question.
      if (await PlatformWorkGate.platformUpdating()) throw new PlatformUpdatingError();
      return install();
    });
  }

  /** Runs an update that replaces the platform's own files in place, as work plugin installs wait for. */
  static async whileUpdatingInPlace<T>(db: unknown, update: () => Promise<T>): Promise<T> {
    if (await PlatformWorkGate.pluginsInstalling()) throw new Error('Plugins are being installed. Update the platform once they are done.');
    return PlatformWorkGate.marked(db, PlatformWork.PLATFORM, update);
  }

  static async pluginsInstalling(): Promise<boolean> {
    return (await PlatformWorkGate.running()) === PlatformWork.PLUGINS.value;
  }

  /** The platform is being updated, by its updater service or in place. */
  static async platformUpdating(): Promise<boolean> {
    if ((await PlatformWorkGate.running()) === PlatformWork.PLATFORM.value) return true;
    const read = async (key: string) => (await PlatformSettingsService.getSetting(key)) ?? '';
    return PlatformUpdateActivity.isUpdating({
      status: PlatformWorkGate.parse(await read(SystemConstants.META_KEY.FRAMEWORK_UPDATE_STATUS)),
      requested: await read(SystemConstants.META_KEY.FRAMEWORK_UPDATE_REQUEST),
      restartAllowed: await read(SystemConstants.META_KEY.FRAMEWORK_UPDATE_RESTART),
      installed: SystemUpdateService.installedVersion(),
    });
  }

  private static async marked<T>(db: unknown, work: PlatformWork, run: () => Promise<T>): Promise<T> {
    const store = new PlatformMetaStore(db);
    const mark = () => store.write(SystemConstants.META_KEY.PLATFORM_WORK_RUNNING, JSON.stringify({ work: work.value, at: new Date().toISOString() }));
    PlatformWorkGate.installs += 1;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    try {
      await mark();
      heartbeat = setInterval(() => { void mark().catch((error) => PlatformWorkGate.logger.warn(`Could not renew the mark of running work: ${error}`)); }, PlatformWorkGate.HEARTBEAT_MS);
      heartbeat.unref?.();
      return await run();
    } finally {
      clearInterval(heartbeat);
      PlatformWorkGate.installs -= 1;
      // Left behind when this fails, the mark goes stale by itself; the install's own outcome is what counts.
      if (!PlatformWorkGate.installs) {
        await store.write(SystemConstants.META_KEY.PLATFORM_WORK_RUNNING, '')
          .catch((error) => PlatformWorkGate.logger.warn(`Could not clear the mark of finished work: ${error}`));
      }
    }
  }

  private static async running(): Promise<string> {
    const mark = PlatformWorkGate.parse(await PlatformSettingsService.getSetting(SystemConstants.META_KEY.PLATFORM_WORK_RUNNING));
    const at = Date.parse(String(mark?.at ?? ''));
    return Number.isFinite(at) && Date.now() - at < PlatformWorkGate.SILENT_AFTER_MS ? String(mark?.work ?? '') : '';
  }

  private static parse(raw: string | null): Record<string, unknown> | null {
    try {
      return JSON.parse(raw ?? '');
    } catch {
      return null;
    }
  }
}
