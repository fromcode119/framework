import { PluginInvocationKind } from '@core/plugin/host/enums/plugin-invocation-kind.enum';
import { IPluginInvocation } from '@core/plugin/host/interfaces/plugin-invocation.interface';

/** Tells a call somebody may be waiting for from the plugin's own work (`PluginGuestUnusedMemory`). */
export class PluginGuestUse {
  /** Its start and its scheduled work. A kind not listed here is use: the mistake that costs only memory. */
  private static readonly OWN_WORK: ReadonlySet<string> = new Set(
    [PluginInvocationKind.LIFECYCLE, PluginInvocationKind.SCHEDULER, PluginInvocationKind.TENANTS, PluginInvocationKind.JOB].map((kind) => String(kind.value)),
  );
  /** Said to every plugin each time any of them starts. */
  private static readonly STARTED_EVENT = 'plugins:ready';

  static isUse(invocation: Pick<IPluginInvocation, 'kind' | 'args'>): boolean {
    if (PluginGuestUse.OWN_WORK.has(invocation.kind)) return false;
    return !(invocation.kind === String(PluginInvocationKind.HOOK.value) && invocation.args?.[1] === PluginGuestUse.STARTED_EVENT);
  }
}
