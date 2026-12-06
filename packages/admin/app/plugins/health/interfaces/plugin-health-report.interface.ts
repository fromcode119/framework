
import { IPluginHealthEntry } from '@/app/plugins/health/interfaces/plugin-health-entry.interface';
import { IPluginHealthCounts } from '@/app/plugins/health/interfaces/plugin-health-counts.interface';

export interface IPluginHealthReport {
  ok: boolean;
  counts: IPluginHealthCounts;
  held: IPluginHealthEntry[];
  error: IPluginHealthEntry[];
  restartPending: IPluginHealthEntry[];
  entries: IPluginHealthEntry[];
}
