import { ProcessEntry } from '@core/process/process-entry';
import { PluginStartupCode } from '@core/plugin/host/startup/plugin-startup-code';

/**
 * Entry of a plugin's process. Started by `PluginHost` through whichever launcher the deployment has —
 * forked with an IPC channel, or spawned as its own user with the host's socket path on the command
 * line — and with nothing in the environment; everything it needs arrives as the `boot` message.
 *
 * The rest is loaded only after `PluginStartupCode` is in place, so it comes from there: import nothing here.
 */
@ProcessEntry.start('plugin-guest')
export class PluginGuestMain {
  static async main(): Promise<void> {
    PluginStartupCode.install();
    const { PluginGuestProcess } = await import('@core/plugin/host/plugin-guest-process');
    await PluginGuestProcess.run();
  }
}
