import { IPluginInstallProgress } from '@fromcode119/core';

export interface IPluginInstallOperationState {
  id: string;
  pluginSlug: string;
  kind: string;
  status: string;
  phase: string;
  message: string;
  messageKey?: string;
  messageParams?: Record<string, string | number>;
  startedAt: string;
  updatedAt: string;
  dependencySlugs: string[];
  migrationNames: string[];
  error?: string;
  /** A batch's updates held back for the core, stated once by the console. */
  heldForCore?: IPluginInstallProgress['heldForCore'];
  /** A batch's updates that failed while the rest landed or were held. */
  failedUpdates?: IPluginInstallProgress['failedUpdates'];
  /** The plugins a batch installed a new version of. */
  updatedSlugs?: IPluginInstallProgress['updatedSlugs'];
  /** Which of a batch's plugins is being updated and how many remain. Each plugin's own steps follow at once and would hide it. */
  batchStep?: Record<string, string | number>;
  /** A batch's versions to end at, by plugin; absent until it is known that there is something to update. */
  targets?: IPluginInstallProgress['targets'];
}