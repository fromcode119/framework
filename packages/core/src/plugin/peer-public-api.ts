import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';
import { PluginPublicApiNames } from '@core/plugin/host/plugin-public-api-names';

/**
 * A plugin's public API as ANOTHER PLUGIN may see it: without the methods that export or erase a
 * person's data. The platform calls those, behind its own capability checks and policy; reached
 * directly, any plugin allowed to talk to its peers could read or delete anyone's data with neither.
 *
 * The peer is handed a stand-in that never gives out the object behind it. Only members the API itself
 * declares are there (its own, or a class it extends): nothing from `Object` or `Function`, so no
 * `__proto__`, `constructor` or accessor lookup leads back to the real object. Every way of reading
 * answers the same, nothing can be written, and a method comes bound to the real API.
 */
export class PeerPublicApi {
  private static readonly NEVER = new Set(['__proto__', 'prototype', 'constructor']);

  static of(pluginSlug: string, publicAPI: unknown): unknown {
    if (!publicAPI || (typeof publicAPI !== 'object' && typeof publicAPI !== 'function')) return publicAPI;
    const real = publicAPI as object;
    // Asked on every read: a plugin declares its datasets after others already hold its API.
    const visible = (property: string | symbol): boolean => typeof property === 'string'
      && !PeerPublicApi.NEVER.has(property)
      && !PersonalDataRegistry.handlerNames(pluginSlug).has(property)
      && PeerPublicApi.declares(real, property);
    const read = (property: string | symbol): unknown => {
      // The names an isolated plugin described itself with, asked when its API is handed to another.
      if (property === PluginPublicApiNames.KEY) {
        const names: unknown = Reflect.get(real, property);
        return Array.isArray(names) ? names.filter((name) => !PersonalDataRegistry.handlerNames(pluginSlug).has(name)) : names;
      }
      if (!visible(property)) return undefined;
      const value: unknown = Reflect.get(real, property);
      if (value === real) return undefined;
      if (typeof value !== 'function') return value;
      // Asked again at the CALL: a method taken hold of before its dataset was declared stays taken hold of.
      return (...args: unknown[]) => {
        if (!visible(property)) throw new Error(`"${String(property)}" of plugin "${pluginSlug}" is not callable by another plugin`);
        return Reflect.apply(value, real, args);
      };
    };
    return new Proxy(Object.create(null) as Record<string, unknown>, {
      get: (_shell, property) => read(property),
      has: (_shell, property) => visible(property),
      ownKeys: () => Reflect.ownKeys(real).filter(visible),
      getOwnPropertyDescriptor: (_shell, property) => (
        visible(property) && Object.prototype.hasOwnProperty.call(real, property)
          ? { configurable: true, enumerable: Boolean(Reflect.getOwnPropertyDescriptor(real, property)?.enumerable), value: read(property) }
          : undefined
      ),
      getPrototypeOf: () => null,
      set: () => false,
      defineProperty: () => false,
      deleteProperty: () => false,
      setPrototypeOf: () => false,
    });
  }

  private static declares(real: object, property: string): boolean {
    for (let at: object | null = real; at && at !== Object.prototype && at !== Function.prototype; at = Reflect.getPrototypeOf(at)) {
      if (Reflect.getOwnPropertyDescriptor(at, property)) return true;
    }
    return false;
  }
}
