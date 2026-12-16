import { PluginGuest } from '@core/plugin/host/plugin-guest';
import { PluginGuestIdleMemory } from '@core/plugin/host/memory/plugin-guest-idle-memory';
import { GuestEntryPort } from '@core/process/guest-entry-port';
import { MessagePortEvent } from '@core/process/enums/message-port-event.enum';

/** A plugin's process once its code can be loaded: connects to the host and serves it. */
export class PluginGuestProcess {
  static async run(): Promise<void> {
    const port = await GuestEntryPort.connect();
    const guest = new PluginGuest(port);
    // Not an exit any more: another api may hold this process, or be about to (a deploy's next one).
    port.on(MessagePortEvent.DISCONNECT, () => guest.primaryLost());
    new PluginGuestIdleMemory().start();
    process.on('unhandledRejection', (reason) => {
      console.error('plugin-guest: unhandled rejection', reason instanceof Error ? reason.stack : reason);
    });
  }
}
