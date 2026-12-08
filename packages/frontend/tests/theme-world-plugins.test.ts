import { beforeAll, describe, expect, it } from 'vitest';
import { ContextBridge } from '@fromcode119/react/context-bridge';
import { ThemeServerRegistry } from '@/lib/ssr/theme-server-registry';
import { ThemeWorldPlugins } from '@/lib/ssr/theme-world-plugins';
import { IPluginProvisions } from '@/lib/ssr/interfaces/plugin-provisions.interface';

/**
 * A world loads a plugin's server bundle only when a page looks up something it provides. The page must
 * still be the one a world holding every plugin renders: wherever registration order breaks a tie, the
 * plugin's rank in the generation decides, not when it was loaded.
 */
describe('ThemeWorldPlugins — plugins loaded on demand land where loading them all puts them', () => {
  const order = ['alpha', 'beta', 'gamma'];
  const components: Record<string, () => null> = {};
  const component = (name: string) => (components[name] ||= Object.assign(() => null, { displayName: name }));

  /** What each plugin's bundle registers when it runs — ties in priority on purpose. */
  const bundles: Record<string, () => void> = {
    alpha: () => {
      ContextBridge.registerSlotComponent('header', component('alpha-header'), 'alpha', 1);
      ContextBridge.registerOverride('block.hero', component('alpha-hero'), 'alpha', 1);
      ContextBridge.registerTranslations({ en: { shared: { label: 'alpha' } } });
      ContextBridge.registerPluginApi('org.example', 'shared', 'alpha-client');
    },
    beta: () => {
      ContextBridge.registerSlotComponent('header', component('beta-header'), 'beta', 1);
      ContextBridge.registerSlotComponent('footer', component('beta-footer'), 'beta', 1);
    },
    gamma: () => {
      ContextBridge.registerSlotComponent('header', component('gamma-header'), 'gamma', 1);
      ContextBridge.registerOverride('block.hero', component('gamma-hero'), 'gamma', 1);
      ContextBridge.registerTranslations({ en: { shared: { label: 'gamma' } } });
      ContextBridge.registerPluginApi('org.example', 'shared', 'gamma-client');
    },
  };

  const provisions: IPluginProvisions = {
    plugins: {
      alpha: { boot: false, slots: ['header'], overrides: ['block.hero'], apis: ['org.example:shared'], translations: ['shared'], designs: [] },
      beta: { boot: true, slots: ['header', 'footer'], overrides: [], apis: [], translations: [], designs: [] },
      gamma: { boot: false, slots: ['header'], overrides: ['block.hero'], apis: ['org.example:shared'], translations: ['shared'], designs: ['page:shop'] },
    },
  };

  const load = async (slug: string) => bundles[slug]();
  const theme = () => ContextBridge.registerSlotComponent('header', component('theme-header'), 'theme', 1);

  const snapshot = (signature: string) => ({
    header: (ThemeServerRegistry.slotMap(signature).header as Array<{ component: { displayName: string } }>).map((entry) => entry.component.displayName),
    hero: (ThemeServerRegistry.overrideMap(signature)['block.hero'] as { component: { displayName: string } }).component.displayName,
    translations: ThemeServerRegistry.translationPayloads(signature),
    api: ThemeServerRegistry.pluginApi(signature, 'org.example', 'shared'),
  });

  const build = async (signature: string, index: IPluginProvisions | null) => {
    const state = ThemeServerRegistry.beginGeneration();
    theme();
    const plugins = new ThemeWorldPlugins(signature, order, index, load, (c) => c);
    await plugins.boot(state);
    await state.warmOverrides((c) => c);
    ThemeServerRegistry.publishGeneration(signature, state);
    return plugins;
  };

  beforeAll(() => {
    ThemeServerRegistry.install(ContextBridge, {});
  });

  it('boots with only the plugins the index marks for every page', async () => {
    const plugins = await build('lazy-boot', provisions);
    expect(plugins.loadedSlugs()).toEqual(['beta']);
    expect(plugins.pending).toBe(true);
  });

  it('without an index loads every plugin at boot', async () => {
    const plugins = await build('eager-boot', null);
    expect(plugins.loadedSlugs()).toEqual(order);
    expect(plugins.pending).toBe(false);
  });

  it('asks for the plugins that provide what a render looked up, in generation order', async () => {
    const plugins = await build('lazy-demand', provisions);
    plugins.need('slot', 'footer');
    expect(plugins.takeWanted()).toEqual([]);
    plugins.need('design', 'page:shop');
    plugins.need('api', 'org.example:shared');
    expect(plugins.takeWanted()).toEqual(['alpha', 'gamma']);
    plugins.need('translation', 'shared.label');
    expect(plugins.takeWanted()).toEqual(['alpha', 'gamma']);
    plugins.need('translation', 'unrelated.key');
    expect(plugins.takeWanted()).toEqual([]);
    plugins.needEvery('override');
    expect(plugins.takeWanted()).toEqual(['alpha', 'gamma']);
  });

  it('holds what a world loading every plugin holds, whatever order the plugins arrive in', async () => {
    await build('eager', null);
    const plugins = await build('lazy', provisions);
    await plugins.load(['gamma']);
    await plugins.load(['alpha']);
    expect(plugins.pending).toBe(false);
    expect(snapshot('lazy')).toEqual(snapshot('eager'));
    expect(snapshot('eager')).toEqual({
      header: ['theme-header', 'alpha-header', 'beta-header', 'gamma-header'],
      hero: 'alpha-hero',
      translations: [{ en: { shared: { label: 'alpha' } } }, { en: { shared: { label: 'gamma' } } }],
      api: 'gamma-client',
    });
  });

  it('loads a plugin once, however many renders ask for it', async () => {
    let runs = 0;
    const plugins = new ThemeWorldPlugins('once', order, provisions, async (slug) => {
      runs += slug === 'alpha' ? 1 : 0;
    }, (c) => c);
    const state = ThemeServerRegistry.beginGeneration();
    await plugins.boot(state);
    ThemeServerRegistry.publishGeneration('once', state);
    await Promise.all([plugins.load(['alpha']), plugins.load(['alpha'])]);
    expect(runs).toBe(1);
  });
});
