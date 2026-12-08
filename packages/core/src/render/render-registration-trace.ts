import { IRenderRegistrationObserver } from '@core/render/interfaces/render-registration-observer.interface';

/**
 * Says out loud when a storefront bundle registers something into a framework registry outside the
 * context bridge, and when a render looks such a registration up.
 *
 * A server-render world loads an extension's storefront bundle only when a page it renders needs one of
 * the extension's registrations. To know which extension provides what, the world loads each bundle once
 * in a short-lived process and listens here; to know what a page needs, it listens while it renders.
 * Registrations through the context bridge (slots, overrides, plugin clients, translations) the world
 * captures itself; these are the rest.
 *
 * A `GLOBAL` registration changes how EVERY page renders (an image optimizer, an icon provider), so the
 * extension that makes it is loaded with the world, before any page. A keyed one (`DESIGN`, a default page
 * design by its target) is loaded when a render asks for that key.
 *
 * Nobody listens outside a server-render world, so each call is a null check.
 */
export class RenderRegistrationTrace {
  static readonly GLOBAL = 'global';
  static readonly DESIGN = 'design';

  private static observer: IRenderRegistrationObserver | null = null;

  /** Installs `observer` (or none) and returns the one it replaces, so a caller can put it back. */
  static observe(observer: IRenderRegistrationObserver | null): IRenderRegistrationObserver | null {
    const previous = RenderRegistrationTrace.observer;
    RenderRegistrationTrace.observer = observer;
    return previous;
  }

  static provided(kind: string, key: string): void {
    RenderRegistrationTrace.observer?.provided(kind, key);
  }

  static needed(kind: string, key: string): void {
    RenderRegistrationTrace.observer?.needed(kind, key);
  }

  /** The key of a layout target: its kind and its key. */
  static designKey(targetKind: string, targetKey: string): string {
    return `${targetKind}:${targetKey}`;
  }
}
