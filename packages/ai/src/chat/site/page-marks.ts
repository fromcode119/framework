/**
 * The numbered outlines on a page inside a frame.
 *
 * They stand in the page's own document, so they move with it, and never in its layout. What they look like
 * is the console's stylesheet: its rules for them are copied into the page.
 */
export class PageMarks {
  private static readonly NAME = 'fc-place';
  private static readonly TOKENS = ['--fc-place-color', '--fc-place-text', '--fc-place-halo'];
  /** Room a number needs beside its place before it goes to the corner instead. */
  private static readonly BESIDE = 44;

  private readonly marks: Array<{ number: number; element: HTMLElement; box: HTMLElement }> = [];
  private readonly layer: HTMLElement;

  constructor(private readonly page: Document, places: Map<number, HTMLElement[]>, look: { done: boolean; scale: number }) {
    this.layer = page.createElement('div');
    this.layer.className = `${PageMarks.NAME}-layer${look.done ? ` ${PageMarks.NAME}-layer--done` : ''}`;
    const console = getComputedStyle(document.querySelector('.fc-chat') ?? document.documentElement);
    for (const token of PageMarks.TOKENS) this.layer.style.setProperty(token, console.getPropertyValue(token));
    this.layer.style.setProperty('--fc-place-scale', String(1 / look.scale));
    this.addStyles();
    page.documentElement.append(this.layer);
    for (const [number, elements] of places) {
      for (const element of elements) this.add(number, element);
    }
    this.place();
  }

  /** Puts every outline where its place is now: pictures and fonts arrive after the page does. */
  place(): void {
    const view = this.page.defaultView;
    if (!view) return;
    const width = this.page.documentElement.clientWidth;
    for (const { element, box } of this.marks) {
      const rect = element.getBoundingClientRect();
      const fixed = this.isPinned(element);
      box.hidden = rect.width === 0 || rect.height === 0;
      box.style.position = fixed ? 'fixed' : 'absolute';
      box.style.left = `${rect.left + (fixed ? 0 : view.scrollX)}px`;
      box.style.top = `${rect.top + (fixed ? 0 : view.scrollY)}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      const room = PageMarks.BESIDE * Number(this.layer.style.getPropertyValue('--fc-place-scale'));
      box.dataset.side = width - rect.right > room ? 'end' : rect.left > room ? 'start' : 'corner';
    }
  }

  /** The numbers whose first place is under what can be seen now. */
  below(): number[] {
    const height = this.page.defaultView?.innerHeight ?? 0;
    const first = new Map<number, number>();
    for (const { number, element, box } of this.marks) {
      if (!box.hidden) first.set(number, Math.min(first.get(number) ?? Infinity, element.getBoundingClientRect().top));
    }
    return [...first].filter(([, top]) => top > height - 24).sort((a, b) => a[1] - b[1]).map(([number]) => number);
  }

  /** How far down the view the middle of the first place is; nothing when none is on this page. */
  middle(): number | null {
    const mark = this.marks.find((entry) => !entry.box.hidden);
    if (!mark) return null;
    const rect = mark.element.getBoundingClientRect();
    return rect.top + rect.height / 2;
  }

  /** Brings a number's place to the middle of the view. Nothing happens for a number that is not on this page. */
  reveal(number: number | undefined, smooth: boolean): void {
    const mark = this.marks.find((entry) => (number === undefined || entry.number === number) && !entry.box.hidden);
    if (!mark || !this.page.defaultView) return;
    const rect = mark.element.getBoundingClientRect();
    const height = this.page.defaultView.innerHeight;
    if (number === undefined && rect.top >= 0 && rect.bottom <= height) return;
    this.page.defaultView.scrollBy({ top: rect.top - Math.max(24, (height - rect.height) / 2), behavior: smooth ? 'smooth' : 'instant' });
  }

  private add(number: number, element: HTMLElement): void {
    const box = this.page.createElement('div');
    box.className = PageMarks.NAME;
    const label = this.page.createElement('i');
    label.textContent = String(number);
    box.append(label);
    this.layer.append(box);
    this.marks.push({ number, element, box });
  }

  private isPinned(element: HTMLElement): boolean {
    for (let at: HTMLElement | null = element; at; at = at.parentElement) {
      const position = this.page.defaultView?.getComputedStyle(at).position;
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  }

  private addStyles(): void {
    const rules: string[] = [];
    for (const sheet of document.styleSheets) {
      // Another origin's sheet cannot be read, and holds none of these.
      if (sheet.href && new URL(sheet.href).origin !== window.location.origin) continue;
      for (const rule of sheet.cssRules) if (rule instanceof CSSStyleRule && rule.selectorText.startsWith(`.${PageMarks.NAME}`)) rules.push(rule.cssText);
    }
    const style = this.page.createElement('style');
    style.textContent = rules.join('\n');
    this.layer.append(style);
  }
}
