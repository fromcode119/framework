import { IPluginCoreHoldSummary } from '@core/plugin/interfaces/plugin-core-hold-summary.interface';

export interface IPluginInstallProgress {
  phase: string;
  message: string;
  /** The console words `message` from `plugins.installProgress.<messageKey>`; `message` stays the log's English. */
  messageKey?: string;
  messageParams?: Record<string, string | number>;
  pluginSlug: string;
  /** Set on a batch's steps: the version each plugin it updates is to end at, by slug. */
  targets?: Record<string, string>;
  migrationName?: string;
  dependencySlug?: string;
  /** Set on a batch's last step when updates were held back for the core; the console states it once. */
  heldForCore?: IPluginCoreHoldSummary;
  /** Set on a batch's last step when some updates failed while others landed or were held, so none goes unreported. */
  failedUpdates?: { slug: string; error: string }[];
  /** Set on a batch's last step: the plugins whose new version was installed. */
  updatedSlugs?: string[];
}
