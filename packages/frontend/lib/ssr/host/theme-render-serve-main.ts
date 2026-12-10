import { ProcessEntry } from '@fromcode119/core/process';
import { ThemeRenderServe } from '@/lib/ssr/host/theme-render-serve';

/**
 * Entry of the Node render host the native front starts on demand. Bundled by `build:frontend-host` to
 * `packages/frontend/dist-host/theme-render-serve.cjs`; started through the front's spawner as a guest of its own,
 * with nothing in its environment:
 *
 *   node theme-render-serve.cjs --listen unix:<socket> --socket-mode 666 --themes <dir> --plugins <dir> --app <dir>
 */
@ProcessEntry.start('render-serve')
export class ThemeRenderServeMain {
  static async main(argv: string[] = process.argv.slice(2)): Promise<void> {
    const flag = (name: string): string => {
      const index = argv.indexOf(name);
      const value = index >= 0 ? String(argv[index + 1] ?? '') : '';
      if (!value) throw new Error(`render-serve: ${name} is required`);
      return value;
    };
    const listen = flag('--listen');
    if (!listen.startsWith('unix:')) throw new Error('render-serve: --listen takes unix:<socket>');
    const serve = new ThemeRenderServe({ themesDir: flag('--themes'), pluginsDir: flag('--plugins'), frontendDir: flag('--app') });
    await serve.listen(listen.slice('unix:'.length), parseInt(flag('--socket-mode'), 8));
    process.on('unhandledRejection', (reason) => {
      console.error('render-serve: unhandled rejection', reason instanceof Error ? reason.stack : reason);
    });
  }
}
