import type { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';

/**
 * A plugin that used a capability it does not declare while it was starting does not start — even when
 * its own code caught the refusal. The context records the violation (`ContextSecurityProxy`); the
 * start checks it once its hooks have run, and the failure path rolls a new version back.
 */
export class PluginStartViolation {
  static refuse(plugin: ILoadedPlugin): void {
    const capability = plugin.securityViolation;
    if (!capability) return;
    plugin.securityViolation = undefined;
    throw new Error(`Security Violation: Missing "${capability}" capability.`);
  }
}
