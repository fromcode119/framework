import { PluginCapabilityUseGuard } from '../plugin-capability-use-guard';
import { ArchorCommand } from './arch-guard-command';

/** `arch-guard plugin-capability-use` — a plugin uses only the context members its manifest declares. */
export class PluginCapabilityUseCommand extends ArchorCommand {
  readonly summary = 'Plugins must declare the capability of every guarded context member they use.';

  run(_argv: string[]): number {
    return PluginCapabilityUseGuard.run() ?? 0;
  }
}
