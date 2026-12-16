import { ThemeSsrRuntime, IPluginProvision, IPluginProvisions } from '@fromcode119/document-plan';
import { ThemeServerRegistry } from '@/lib/ssr/theme-server-registry';
import { ThemeServerRegistryState } from '@/lib/ssr/theme-server-registry-state';

/**
 * What each of a site's plugins provides (`IPluginProvisions`): every bundle loaded once, each into a registry state of
 * its own that is thrown away after, with the render registrations it makes traced. The same measure for a Node world
 * (`ThemeWorldBuilder.probe`) and the native program (`ProgramWorld.probe`), each in a process that ends after
 * answering, because a bundle registers only when it is first evaluated.
 */
export class ThemeWorldProbe {
  /** `load` imports one plugin's bundle and says whether it could; the theme is loaded already. */
  static async measure(runtime: ThemeSsrRuntime, slugs: string[], load: (slug: string) => Promise<boolean>): Promise<IPluginProvisions> {
    const trace = runtime.frameworkCore.RenderRegistrationTrace;
    const provisions: IPluginProvisions = { plugins: {} };
    for (const slug of slugs) {
      const state = ThemeServerRegistry.beginGeneration();
      const designs: string[] = [];
      let everyPage = false;
      const previous = trace.observe({
        provided: (kind: string, key: string) => {
          if (kind === trace.DESIGN) designs.push(key);
          else everyPage = true;
        },
        needed: () => undefined,
      });
      let loaded = false;
      try {
        loaded = await load(slug);
      } finally {
        trace.observe(previous);
        ThemeServerRegistry.discardGeneration(state);
      }
      provisions.plugins[slug] = ThemeWorldProbe.provisionOf(state, designs, everyPage || !loaded);
    }
    return provisions;
  }

  private static provisionOf(state: ThemeServerRegistryState, designs: string[], boot: boolean): IPluginProvision {
    const { slots, overrides, apis, translations, everyPage } = state.provisions();
    return { boot: boot || everyPage, slots, overrides, apis, translations, designs };
  }
}
