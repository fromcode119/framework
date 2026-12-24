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
}