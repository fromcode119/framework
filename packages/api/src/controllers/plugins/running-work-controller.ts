import { Request, Response } from 'express';
import { BaseController, PluginManager } from '@fromcode119/core';
import { PluginInstallOperationService } from '@api/services/plugin-install-operation-service';
import { PluginAutoUpdater } from '@api/services/plugin-auto-updater';
import { UpdaterStatusStore } from '@api/services/system/updater-status-store';

/**
 * What the platform is updating right now, and how the last updates ended, for a console that was not
 * looked at while they ran. An open console asks this every few seconds, so it reads only
 * what is already known here: no marketplace and no release list is asked.
 */
export class RunningWorkController extends BaseController {
  private readonly updater: UpdaterStatusStore;
  private readonly db: any;

  constructor(manager: PluginManager) {
    super();
    this.db = (manager as any).db;
    this.updater = new UpdaterStatusStore(this.db);
  }

  async show(_req: Request, res: Response) {
    const [platform, plugins, lastPlatform, lastPlugins] = await Promise.all([
      this.updater.isUpdating(),
      PluginInstallOperationService.getInstance().runningBatch(),
      this.updater.lastEnded(),
      PluginAutoUpdater.lastInstalled(this.db),
    ]);
    res.json({ platform, plugins, ended: { platform: lastPlatform, plugins: lastPlugins } });
  }
}
