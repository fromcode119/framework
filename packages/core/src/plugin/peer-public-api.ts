import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';

/**
 * A plugin's public API as ANOTHER PLUGIN may see it: without the methods that export or erase a
 * person's data. The platform calls those, behind its own capability checks and policy; reached
 * directly, any plugin allowed to talk to its peers could read or delete anyone's data with neither.
 *
 * The peer is handed a stand-in that never gives out the object behind it: every way of reading a
 * member goes through the same question, there is no prototype to walk, nothing can be written, and a
 * method comes bound to the real API so it needs no reference to it from the caller.
 */
export class PeerPublicApi {
  static of(pluginSlug: string, publicAPI: unknown): unknown {
    if (!publicAPI || (typeof publicAPI !== 'object' && typeof publicAPI !== 'function')) return publicAPI;
    const real = publicAPI as Record<string, unknown>;
    // Asked on every read: a plugin declares its datasets after others already hold its API.
    const visible = (property: string | symbol): boolean => (
      !(typeof property === 'string' && PersonalDataRegistry.handlerNames(pluginSlug).has(property))
    );
    const read = (property: string | symbol): unknown => {
      if (!visible(property) || property === 'prototype' || property === 'constructor') return undefined;
      const value = Reflect.get(real, property);
      return typeof value === 'function' ? (...args: unknown[]) => Reflect.apply(value, real, args) : value;
    };
    return new Proxy(Object.create(null) as Record<string, unknown>, {
      get: (_shell, property) => read(property),
      has: (_shell, property) => visible(property) && Reflect.has(real, property),
      ownKeys: () => Reflect.ownKeys(real).filter((property) => visible(property) && property !== 'prototype'),
      getOwnPropertyDescriptor: (_shell, property) => (
        visible(property) && property !== 'prototype' && Object.prototype.hasOwnProperty.call(real, property)
          ? { configurable: true, enumerable: Boolean(Object.getOwnPropertyDescriptor(real, property)?.enumerable), value: read(property) }
          : undefined
      ),
      getPrototypeOf: () => null,
      set: () => false,
      defineProperty: () => false,
      deleteProperty: () => false,
      setPrototypeOf: () => false,
    });
  }
}
