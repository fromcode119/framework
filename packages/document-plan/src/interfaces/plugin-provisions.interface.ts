import { IPluginProvision } from './plugin-provision.interface';

/** One generation's index of what each plugin's server bundle provides, by plugin slug. */
export interface IPluginProvisions {
  plugins: Record<string, IPluginProvision>;
}
