import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { Logger } from '@core/logging';

/**
 * After a plugin's process is replaced, the collections the replaced process registered and the new one
 * did not register again are forgotten.
 *
 * Registering again refreshes a collection in place, but nothing removed one: a release that RETIRED a
 * collection left it registered — on the admin's menu, its list and its CRUD — until the api restarted,
 * and the hot update's schema sync could even create its table again after a migration dropped it.
 *
 * The new process's registrations are applied after the switch; once every one of them has settled,
 * a collection of this plugin that none of them registered is dropped. If any registration failed,
 * nothing is dropped: an incomplete picture must never remove a collection that is still in use.
 * The same when it registered none at all: an update retires a collection, not every one of them, and a
 * plugin without its collections shows raw stored values on every page.
 */
export class PluginHostCollectionPrune {
  private static readonly REGISTERED_EVENT = 'collection:registered';

  /**
   * Applies the new process's registrations and watches them. Every one is applied even when one throws
   * at once: stopping there left the asynchronous failures already started with nobody awaiting them — an
   * unhandled rejection per failed swap. The first immediate failure is thrown once all were applied.
   */
  static applyAll<T>(manager: IPluginManagerInterface, slug: string, logger: Logger, registrations: T[], apply: (registration: T) => unknown): void {
    const watch = PluginHostCollectionPrune.watch(manager, slug, logger);
    const thrown: unknown[] = [];
    const applied = registrations.map((registration) => {
      try { return apply(registration); } catch (error) { thrown.push(error); return Promise.reject(error); }
    });
    watch(applied);
    if (thrown.length) throw thrown[0];
  }

  /** Starts watching what the new process registers; call it before applying the new registrations. */
  static watch(manager: IPluginManagerInterface, slug: string, logger: Logger): (applied: unknown[]) => void {
    const registered = new Set<unknown>();
    const listener = (data: any) => { if (data?.pluginSlug === slug && data?.collection) registered.add(data.collection); };
    manager.hooks.on(PluginHostCollectionPrune.REGISTERED_EVENT, listener);
    return (applied) => {
      void Promise.allSettled(applied.map((result) => Promise.resolve(result))).then((results) => {
        manager.hooks.off(PluginHostCollectionPrune.REGISTERED_EVENT, listener);
        if (results.some((result) => result.status === 'rejected')) return;
        const owned = [...manager.registeredCollections.values()].filter((entry) => entry.pluginSlug === slug).length;
        if (owned && !registered.size) {
          logger.error(`the new process of "${slug}" registered none of its ${owned} collection(s); keeping them all`);
          return;
        }
        for (const [key, entry] of [...manager.registeredCollections]) {
          if (entry.pluginSlug !== slug || registered.has(entry.collection)) continue;
          manager.registeredCollections.delete(key);
          logger.info(`collection "${key}" is no longer registered by "${slug}"; removed`);
        }
      });
    };
  }
}
