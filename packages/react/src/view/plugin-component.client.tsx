import { Reactor } from '@fromcode119/react-class-components';
import { PluginsFacade, RuntimeBootHintConstants } from '@fromcode119/core/client';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { PluginRuntimeValue } from '@react/plugin-runtime-value';
import { PluginNavigation } from '@react/plugin-navigation';
import { AccountPageRecords } from '@react/account/account-page-records';
import { ITranslationContextValue } from '@react/context/interfaces/translation-context-value.interface';

/**
 * Base class for hook-free plugin UI components. Extends {@link Reactor}, so subclasses get the
 * `@bound` / `@watch` / `@state` OOP ergonomics for free, and reads {@link PluginRuntimeContext}
 * as the class contextType so they access runtime values via `this.runtime` / `this.t` /
 * `this.namespace()` without calling `ContextHooks`. Requires a {@link PluginRuntimeProvider}
 * ancestor (mounted by the admin/theme plugin host).
 */
export abstract class PluginComponent<P = Record<string, unknown>, S = Record<string, unknown>>
  extends Reactor<P, S> {
  static contextType = PluginRuntimeContext.context;
  declare context: PluginRuntimeValue;

  protected get runtime(): PluginRuntimeValue {
    return this.context;
  }

  protected get plugins(): any {
    return this.context?.plugins;
  }

  /**
   * Navigation for this page's own buttons.
   *
   * ALWAYS a real object, deliberately: a nullable one invites `this.navigation?.push(...)`, and an
   * optional chain over a missing contract is what turned every Hub list button into a silent no-op.
   * With no provider it still navigates, by full page load.
   */
  protected get navigation(): PluginNavigation {
    return this.context?.navigation ?? new PluginNavigation();
  }

  /**
   * Translation function.
   *
   * The no-provider fallback honours the caller's `defaultValue`. It used to be `(key) => key`, which
   * DISCARDED the third argument every call site passes — so a missing `PluginRuntimeProvider` did not
   * degrade to readable English, it printed the raw key into the DOM. That is exactly what shipped on
   * the storefront: SSR never mounted the provider, and `aria-label="<plugin>.collection.loading"`
   * went out in the HTML on first paint. The provider gap is fixed in `ThemeSsrRuntime.provide`; this
   * makes the failure mode legible rather than user-visible if it ever recurs.
   */
  protected get t(): ITranslationContextValue['t'] {
    return this.context?.translation?.t
      ?? ((key: string, _params?: Record<string, unknown>, defaultValue?: string) => defaultValue || key);
  }

  /**
   * Spread onto the root of a state that cannot show anything until the browser runtime runs — a loading
   * state waiting on the reader's own data. The storefront otherwise delays the runtime until the visitor
   * interacts or the page sits idle, which would leave this state on screen for seconds.
   */
  protected get bootNowAttributes(): Record<string, string> {
    return { [RuntimeBootHintConstants.ATTRIBUTE]: '' };
  }

  /**
   * A record of the signed-in person's that came inside this account page (`ui.pagePrefetch` with `account`), as
   * `<plugin>:<key>`; null when the page came without it or the person has since moved on, and then the panel loads it.
   * For a panel's first state only.
   */
  protected accountRecord<T = any>(key: string): T | null { // eslint-disable-line @typescript-eslint/no-explicit-any
    return AccountPageRecords.read<T>(key);
  }

  /** `timeZone` for the dates of an account panel: the page's first draw must read the same on the server and in the browser. */
  protected get accountTimeZone(): string | undefined {
    return AccountPageRecords.timeZone();
  }

  protected get globalSettings(): Record<string, any> {
    return this.context?.globalSettings ?? {};
  }

  protected get locale(): string {
    return this.context?.locale ?? 'en';
  }

  protected get api(): any {
    return this.context?.api;
  }

  protected get collections(): any[] {
    return this.context?.collections ?? [];
  }

  /** Cross-plugin namespace facade, e.g. `this.namespace('org.fromcode').billing.listCurrencies()`. */
  protected namespace(namespace: string): any {
    const registry: any = this.context?.plugins;
    if (!registry) return undefined;
    const facade = new PluginsFacade({
      has: (targetNamespace: string, slug: string): boolean => registry.hasPluginApi?.(targetNamespace, slug) ?? false,
      resolve: (targetNamespace: string, slug: string): unknown => registry.getPluginApi?.(targetNamespace, slug),
      // The browser registry is looked up by slug only; "who offers X" (`offering`) is answered server-side.
      slugs: (): string[] => [],
    });
    return facade.namespace(namespace);
  }

  /**
   * Hands another plugin's browser client to `run`: at once when it is there, otherwise as soon as it
   * registers. Each plugin's bundle arrives on its own, so a component that looks once while mounting can
   * find a plugin missing that is only still loading. Returns what stops the waiting; call it on unmount.
   */
  protected whenPlugin(namespace: string, slug: string, run: (api: any) => void): () => void { // eslint-disable-line @typescript-eslint/no-explicit-any
    const registry: any = this.context?.plugins; // eslint-disable-line @typescript-eslint/no-explicit-any
    const present = registry?.getPluginApi?.(namespace, slug);
    if (present) {
      run(present);
      return () => undefined;
    }
    let stop: () => void = () => undefined;
    stop = registry?.pluginApiSubscription?.subscribe(() => {
      const api = registry.getPluginApi(namespace, slug);
      if (!api) return;
      stop();
      run(api);
    }) ?? stop;
    return () => stop();
  }
}
