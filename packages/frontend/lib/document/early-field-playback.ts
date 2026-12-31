import { EarlyPlace } from '@/lib/document/early-place';
import { IEarlyTypedField } from '@/lib/document/interfaces/early-typed-field.interface';

/**
 * Puts what was typed before the runtime booted into the component that owns the field.
 *
 * React reports a change only when a field's value differs from the last one it saw, and the first one it
 * sees is what the visitor already typed. So the field is emptied through the element's own property
 * (which React watches) and filled again through the prototype's (which it does not), and the event that
 * follows is a change like any other.
 */
export class EarlyFieldPlayback {
  /** How long the field's place is watched, in 50 ms steps: a page drawn anew puts another, empty field there. */
  private static readonly WATCH_LIMIT = 100;

  static start(win: Window, field: IEarlyTypedField, filled: ReadonlySet<Element> = new Set(), attempt = 0): void {
    win.setTimeout(() => {
      const elements = EarlyPlace.all(win.document, field.path);
      for (const element of elements) if (!filled.has(element)) EarlyFieldPlayback.fill(element as HTMLInputElement, field);
      if (attempt < EarlyFieldPlayback.WATCH_LIMIT) EarlyFieldPlayback.start(win, field, new Set([...filled, ...elements]), attempt + 1);
    }, attempt === 0 ? 0 : 50);
  }

  /** Into markup nothing listens to: the value alone, with no event. A chosen file cannot be put back. */
  static restore(element: Element | null, field: IEarlyTypedField): void {
    const input = element as HTMLInputElement | null;
    if (!input || input.type === 'file') return;
    if (input.type === 'checkbox' || input.type === 'radio') input.checked = field.checked;
    else input.value = field.value;
  }

  private static fill(element: HTMLInputElement, field: IEarlyTypedField): void {
    // Typing may have gone on after the runtime took over: the field itself knows best while it holds something.
    const value = element.value || field.value;
    // A part of the page still waiting to be hydrated is hydrated by the first event that reaches it.
    element.dispatchEvent(new Event('input', { bubbles: true }));
    if (element.type === 'checkbox' || element.type === 'radio') {
      if (element.type === 'radio' && !field.checked) return;
      element.checked = !field.checked;
      element.click();
      return;
    }
    if (element.tagName === 'SELECT' || element.type === 'file') {
      if (element.tagName === 'SELECT') element.value = field.value;
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    element.value = '';
    EarlyFieldPlayback.setQuietly(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private static setQuietly(element: HTMLInputElement, value: string): void {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set?.call(element, value);
  }
}
