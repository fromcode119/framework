import { IServerPluginApiLookup } from '@/lib/ssr/interfaces/server-plugin-api-lookup.interface';

/**
 * The plugin APIs of the render in progress, for code that asks the static bridge (`ContextBridge.getPluginApi`)
 * instead of the React context. The bridge is installed once per process, while which world and which plugin demand
 * a lookup belongs to is per render; `renderToString` is synchronous, so the scope is exactly that render.
 *
 * Without it the static bridge had no lookup on the server at all: a plugin asking it for another plugin's API (money
 * formatting above all) rendered its no-plugin fallback on the server and the real thing in the browser.
 */
export class ServerPluginApiScope {
  private static current: IServerPluginApiLookup | null = null;

  static run<T>(lookup: IServerPluginApiLookup, render: () => T): T {
    const previous = ServerPluginApiScope.current;
    ServerPluginApiScope.current = lookup;
    try {
      return render();
    } finally {
      ServerPluginApiScope.current = previous;
    }
  }

  /** The API, or undefined outside a render or when no loaded plugin registered it. */
  static getPluginApi(namespace: string, slug: string): unknown {
    return ServerPluginApiScope.current?.getPluginApi(namespace, slug);
  }

  static hasPluginApi(namespace: string, slug: string): boolean {
    return ServerPluginApiScope.current?.hasPluginApi(namespace, slug) ?? false;
  }
}
