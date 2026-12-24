import { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';

/** What on this installation keeps a plugin from running, and the alert that says so. */
export interface IPluginRunObstacle {
  reason: PluginHeldReason;
  /** The alert's template file. */
  template: string;
  /** In plain words, naming what to do about it. */
  message: string;
}
