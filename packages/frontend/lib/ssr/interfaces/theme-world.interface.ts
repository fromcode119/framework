import { ThemeSsrRuntime } from '@/lib/ssr/theme-ssr-runtime';
import { ThemeWorldPlugins } from '@/lib/ssr/theme-world-plugins';

/** A built server-render world: the runtime its bundles run in and its plugins, loaded or still to load. */
export interface IThemeWorld {
  runtime: ThemeSsrRuntime;
  plugins: ThemeWorldPlugins;
}
