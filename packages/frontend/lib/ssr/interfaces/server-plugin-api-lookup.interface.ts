/** How the render in progress finds a plugin's API: what the plugin bundles registered, asking for the plugin that provides it. */
export interface IServerPluginApiLookup {
  getPluginApi(namespace: string, slug: string): unknown;
  hasPluginApi(namespace: string, slug: string): boolean;
}
