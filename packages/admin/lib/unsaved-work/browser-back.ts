import { UnsavedWork } from '@/lib/unsaved-work/unsaved-work';

/**
 * The browser's Back and Forward, heard before the console's router draws the other page.
 *
 * Listeners on `window` are called in the order they were added, capture or not, and the router adds its
 * own while the page starts. So this one is added first (`instrumentationClientInject` in `next.config.ts`)
 * and asks through an event of its own: whoever cancels it keeps the router from hearing the move.
 */
export class BrowserBack {
  private static onPopState(event: PopStateEvent): void {
    if (!window.dispatchEvent(new Event(UnsavedWork.BACK_EVENT, { cancelable: true }))) event.stopImmediatePropagation();
  }

  /** Runs on class initialisation, which is when the page starts: a module-level call is not allowed here. */
  static {
    window.addEventListener('popstate', BrowserBack.onPopState);
  }
}
