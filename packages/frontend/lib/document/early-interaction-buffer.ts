import { EarlyPlace } from '@/lib/document/early-place';
import { StorefrontDocumentContract } from '@/lib/document/storefront-document-contract';
import { EarlyFieldPlayback } from '@/lib/document/early-field-playback';
import { IEarlyTypedField } from '@/lib/document/interfaces/early-typed-field.interface';

/**
 * Keeps what a visitor does before the storefront runtime has booted.
 *
 * The islands document is server HTML; its buttons work only once the runtime script has loaded and
 * `hydrateRoot` has attached React's listeners. On a slow phone that is several seconds, and a tap on
 * "Order now" in that window did nothing at all — no error, no feedback, and the visitor assumes the
 * shop is broken. React replays events that arrive DURING hydration; nothing caught the ones that
 * arrived before it.
 *
 * {@link bootstrap} runs as a synchronous inline `<script>` in `<head>`, so it is listening before the
 * first paint. It holds back clicks on controls that need JavaScript (buttons, and elements with a
 * button role) and form submissions, and marks each held control. Links and labels are left to the
 * browser. A field is too, but what was put in it is remembered: a component that holds its fields'
 * values starts from empty ones and would wipe the words out. {@link release} is called once the page
 * listens, and plays the held interactions back. A page hydrated in place listens as soon as the runtime
 * mounts. One re-rendered on the fallback path listens when `ServerMarkupHandoff` has taken the server's
 * copy away: until then that copy is the one on screen, so what is done to it goes on being held, and is
 * played back on the live element at the same place. Everything outside that copy is live already.
 *
 * {@link bootstrap} is serialised with `Function.prototype.toString()`, like `ColorSchemeBootScript`:
 * it must stay self-contained — only its parameters and the DOM.
 *
 * The two halves share nothing on `window`: the inline script records what it held in an inert
 * `<script type="application/json">` element and stops when the runtime dispatches {@link RELEASE_EVENT}.
 * Typed values never go into the document (one may be a password): the inline script keeps them to itself
 * and hands them over in that event.
 */
export class EarlyInteractionBuffer {
  /** The inert JSON element in which the inline script records what it held, for the runtime to read. */
  static readonly STATE_ELEMENT_ID = 'fc-early-interactions';

  /** Dispatched on `document` by {@link release}; the inline script stops holding when it arrives. */
  static readonly RELEASE_EVENT = 'fc:early-interactions-release';

  /** Dispatched on `document` by {@link keepTyped}; the inline script hands over what was typed and goes on holding. */
  static readonly TYPED_EVENT = 'fc:early-interactions-typed';

  /** Set on a control whose click is being held; removed when it is played back. */
  static readonly PENDING_ATTRIBUTE = 'data-fc-pending';

  /** How long playback waits for a fallback re-render to put the control back, in 50 ms steps. */
  private static readonly RETRY_LIMIT = 100;

  static bootstrap(stateElementId: string, pendingAttribute: string, releaseEvent: string, typedEvent: string, rootId: string, pageAttribute: string, serverCopySelector: string): void {
    const controlSelector = 'button,[role="button"],input[type="submit"],input[type="button"],input[type="image"]';
    const held: Array<{ path: string; submit: boolean }> = [];
    const pathOf = (element: Element): string => {
      const parts: string[] = [];
      let node: Element | null = element;
      while (node && node !== document.documentElement) {
        if (node.id) { parts.unshift(`[id="${node.id.replace(/["\\]/g, '\\$&')}"]`); break; }
        // A copy of the page stands where the root stood: the same place has the same path in each of them.
        if (node.hasAttribute(pageAttribute)) { parts.unshift(`[id="${rootId}"]`); break; }
        const parent: Element | null = node.parentElement;
        const index = parent ? Array.prototype.indexOf.call(parent.children, node) + 1 : 1;
        parts.unshift(`${node.tagName.toLowerCase()}:nth-child(${index})`);
        node = parent;
      }
      return parts.join('>');
    };
    // While the server's copy is on screen over the live page, only that copy has nobody listening to it.
    const isLive = (element: Element): boolean => {
      const served = document.querySelector(serverCopySelector);
      return served !== null && !served.contains(element);
    };
    const typed = new Map<string, { path: string; value: string; checked: boolean }>();
    const onInput = (event: Event): void => {
      const field = event.target as HTMLInputElement | null;
      if (!field || !/^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName) || isLive(field)) return;
      const path = pathOf(field);
      typed.set(path, { path, value: field.type === 'file' ? '' : field.value, checked: field.checked === true });
    };
    const record = (): void => {
      let state = document.getElementById(stateElementId);
      if (!state) {
        state = document.createElement('script');
        state.setAttribute('type', 'application/json');
        state.id = stateElementId;
        (document.head || document.documentElement).appendChild(state);
      }
      state.textContent = JSON.stringify(held).replace(/</g, '\\u003c');
    };
    const hold = (element: Element, submit: boolean): void => {
      const path = pathOf(element);
      if (!held.some((entry) => entry.path === path)) held.push({ path, submit });
      element.setAttribute(pendingAttribute, '');
      element.setAttribute('aria-busy', 'true');
      record();
    };
    const onClick = (event: Event): void => {
      const target = event.target as Element | null;
      const control = target && target.closest ? target.closest(controlSelector) : null;
      if (!control || (control as HTMLButtonElement).disabled || control.closest('a[href]') || isLive(control)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      hold(control, false);
    };
    const onSubmit = (event: Event): void => {
      if (event.target instanceof Element && isLive(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.target instanceof HTMLFormElement) hold(event.target, true);
    };
    const onTyped = (event: Event): void => {
      ((event as CustomEvent).detail as unknown[] | null)?.push(...Array.from(typed.values()));
    };
    const onRelease = (event: Event): void => {
      onTyped(event);
      document.removeEventListener(typedEvent, onTyped);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onInput, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
      document.removeEventListener(releaseEvent, onRelease);
    };
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener(typedEvent, onTyped);
    document.addEventListener(releaseEvent, onRelease);
  }

  /** What {@link bootstrap} is given, in the document and in the runtime alike. */
  private static bootstrapArgs(): Parameters<typeof EarlyInteractionBuffer.bootstrap> {
    return [
      EarlyInteractionBuffer.STATE_ELEMENT_ID, EarlyInteractionBuffer.PENDING_ATTRIBUTE, EarlyInteractionBuffer.RELEASE_EVENT,
      EarlyInteractionBuffer.TYPED_EVENT, StorefrontDocumentContract.ROOT_ID, EarlyPlace.PAGE_ATTRIBUTE, EarlyPlace.SERVER_COPY_SELECTOR,
    ];
  }

  /** The IIFE for the inline `<script>`. */
  static inlineScript(): string {
    return `(function ${EarlyInteractionBuffer.bootstrap.toString()})(${EarlyInteractionBuffer.bootstrapArgs().map((arg) => JSON.stringify(arg)).join(',')});`;
  }

  /** Start holding again: a page that was released, and is now drawn anew from the server's markup. */
  static hold(): void {
    EarlyInteractionBuffer.bootstrap(...EarlyInteractionBuffer.bootstrapArgs());
  }

  /**
   * Put what was typed so far into the server's copy, which was drawn again from the markup with its fields
   * empty: the visitor goes on typing where they were. The live page gets the words on {@link release}.
   */
  static keepTyped(win: Window = window): void {
    const typed: IEarlyTypedField[] = [];
    win.document.dispatchEvent(new CustomEvent(EarlyInteractionBuffer.TYPED_EVENT, { detail: typed }));
    for (const field of typed) EarlyFieldPlayback.restore(EarlyPlace.served(win.document, field.path), field);
  }

  /**
   * Stop holding and play back what was held. Called when the page listens: right after `hydrateRoot`
   * (a click on a boundary still hydrating is one React replays), or when the handover is over. Calling
   * it again with nothing held does nothing.
   */
  static release(win: Window = window): void {
    const doc = win.document;
    const typed: IEarlyTypedField[] = [];
    doc.dispatchEvent(new CustomEvent(EarlyInteractionBuffer.RELEASE_EVENT, { detail: typed }));
    const state = doc.getElementById(EarlyInteractionBuffer.STATE_ELEMENT_ID);
    const held = EarlyInteractionBuffer.readHeld(state?.textContent || '');
    state?.remove();
    doc.querySelectorAll(`[${EarlyInteractionBuffer.PENDING_ATTRIBUTE}]`).forEach((element) => {
      element.removeAttribute(EarlyInteractionBuffer.PENDING_ATTRIBUTE);
      element.removeAttribute('aria-busy');
    });
    // The words first: a held submission reads them.
    for (const field of typed) EarlyFieldPlayback.start(win, field);
    for (const entry of held) EarlyInteractionBuffer.playBack(win, entry, 0);
  }

  private static readHeld(json: string): Array<{ path: string; submit: boolean }> {
    if (!json) return [];
    try {
      const parsed = JSON.parse(json);
      return Array.isArray(parsed) ? parsed.map((entry) => ({ path: String(entry?.path || ''), submit: entry?.submit === true })).filter((entry) => entry.path) : [];
    } catch {
      return [];
    }
  }

  private static playBack(win: Window, entry: { path: string; submit: boolean }, attempt: number): void {
    win.setTimeout(() => {
      const element = EarlyPlace.live(win.document, entry.path);
      if (!element) {
        if (attempt < EarlyInteractionBuffer.RETRY_LIMIT) EarlyInteractionBuffer.playBack(win, entry, attempt + 1);
        return;
      }
      if (entry.submit && element.tagName === 'FORM') (element as HTMLFormElement).requestSubmit();
      else (element as HTMLElement).click();
    }, attempt === 0 ? 0 : 50);
  }
}
