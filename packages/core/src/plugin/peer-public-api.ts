import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';

/**
 * A plugin's public API as ANOTHER PLUGIN may see it: without the methods that export or erase a
 * person's data. The platform calls those, behind its own capability checks and policy; reached
 * directly, any plugin allowed to talk to its peers could read or delete anyone's data with neither.
 */
export class PeerPublicApi {
  static of(pluginSlug: string, publicAPI: unknown): unknown {
    if (!publicAPI || (typeof publicAPI !== 'object' && typeof publicAPI !== 'function')) return publicAPI;
    return new Proxy(publicAPI as Record<string, unknown>, {
      // Asked on every read: a plugin declares its datasets after others already hold its API.
      get: (target, property, receiver) => (
        PeerPublicApi.isWithheld(pluginSlug, property) ? undefined : Reflect.get(target, property, receiver)
      ),
      has: (target, property) => !PeerPublicApi.isWithheld(pluginSlug, property) && Reflect.has(target, property),
    });
  }

  private static isWithheld(pluginSlug: string, property: string | symbol): boolean {
    return typeof property === 'string' && PersonalDataRegistry.handlerNames(pluginSlug).has(property);
  }
}
