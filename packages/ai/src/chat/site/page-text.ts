import { IPagePlace } from '@ai/chat/interfaces/page-place.interface';
import { IPageSpot } from '@ai/chat/interfaces/page-spot.interface';
import { IPageSwap } from '@ai/chat/interfaces/page-swap.interface';
import { ValuePairs } from '@ai/chat/site/value-pairs';

/**
 * Finds changed values on a page of the site, and shows the page as it would read with them.
 *
 * The page is what the site itself sent; nothing here is written anywhere. What stood on it before is
 * kept, so the person can go back and forth between now and then.
 */
export class PageText {
  private static readonly SKIPPED = 'script,style,noscript,template,title,head';
  /** A number is only taken for the changed one where little else is said beside it, as in a price. */
  private static readonly NUMBER_ROOM = 24;

  private readonly found = new Map<number, HTMLElement[]>();
  private readonly swaps: IPageSwap[] = [];

  constructor(private readonly page: Document, places: IPagePlace[]) {
    const wanted = places.flatMap(({ number, pairs }) => pairs.map((pair) => ({ number, pair })));
    const taken = new Set<HTMLElement>();
    // The longest text first: a short one is often a part of it, and one place has one number.
    for (const text of [...new Set(wanted.map(({ pair }) => pair.before))].sort((a, b) => b.length - a.length)) {
      const same = wanted.filter(({ pair }) => pair.before === text);
      const free = this.locate(text).filter(({ element }) => !taken.has(element));
      free.forEach(({ element, swap }, index) => {
        // Fields that say the same are told apart by their order; the last has whatever repeats it.
        const { number, pair } = same[Math.min(index, same.length - 1)];
        taken.add(element);
        this.swaps.push(swap(pair.after));
        this.found.set(number, [...(this.found.get(number) ?? []), element]);
      });
    }
  }

  /** The elements each number stands at; a number that is not on this page is missing. */
  get places(): Map<number, HTMLElement[]> {
    return this.found;
  }

  show(after: boolean): void {
    for (const swap of this.swaps) swap(after);
  }

  private locate(before: string): IPageSpot[] {
    if (PageText.isAddress(before)) return this.pictures(before);
    const number = PageText.numberOf(before);
    if (number !== null) return this.numbers(number);
    const wanted = ValuePairs.flat(before);
    if (wanted.length < 2) return [];
    return this.holders(wanted).map((element) => ({ element, swap: (after) => this.textSwap(element, wanted, ValuePairs.flat(after)) }));
  }

  /** The innermost elements whose text holds the wanted one, however the page splits it into tags. */
  private holders(wanted: string): HTMLElement[] {
    const holds = (element: Element) => ValuePairs.flat(element.textContent ?? '').includes(wanted);
    const inner = (element: HTMLElement): HTMLElement[] => {
      const deeper = [...element.children].filter((child) => !child.matches(PageText.SKIPPED) && holds(child)) as HTMLElement[];
      return deeper.length ? deeper.flatMap(inner) : [element];
    };
    const body = this.page.body;
    if (!body || !holds(body)) return [];
    // The text can run across the whole page only by chance; then it stands nowhere in particular.
    return inner(body).filter((element) => element !== body);
  }

  private textSwap(element: HTMLElement, wanted: string, after: string): IPageSwap {
    const nodes = this.textNodes(element);
    const single = nodes.find((node) => ValuePairs.flat(node.data).includes(wanted));
    if (single) {
      const before = single.data;
      const next = `${/^\s*/.exec(before)![0]}${ValuePairs.flat(before).split(wanted).join(after)}${/\s*$/.exec(before)![0]}`;
      return (isAfter) => { single.data = isAfter ? next : before; };
    }
    const whole = ValuePairs.flat(element.textContent ?? '').split(wanted).join(after);
    const kept = nodes.map((node) => node.data);
    return (isAfter) => nodes.forEach((node, index) => { node.data = isAfter ? (index ? '' : whole) : kept[index]; });
  }

  private numbers(wanted: number): IPageSpot[] {
    const spots: IPageSpot[] = [];
    for (const node of this.textNodes(this.page.body)) {
      const text = node.data;
      if (ValuePairs.flat(text).length > PageText.NUMBER_ROOM || !node.parentElement) continue;
      const token = (text.match(/\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?/g) ?? []).find((entry) => PageText.numberOf(entry) === wanted);
      if (!token) continue;
      const swap = (after: string): IPageSwap => {
        const replaced = text.replace(token, PageText.saidLike(token, after));
        return (isAfter) => { node.data = isAfter ? replaced : text; };
      };
      spots.push({ element: node.parentElement, swap });
    }
    return spots;
  }

  /** The new number written the way the page writes the old one: its decimals and its comma. */
  private static saidLike(token: string, after: string): string {
    const next = PageText.numberOf(after);
    if (next === null) return after;
    const decimals = /[.,](\d+)$/.exec(token)?.[1].length ?? 0;
    return next.toFixed(Math.max(decimals, Number.isInteger(next) ? 0 : 2)).replace('.', token.includes('.') ? '.' : ',');
  }

  private pictures(address: string): IPageSpot[] {
    const name = address.split(/[?#]/)[0].split('/').pop()!;
    return [...this.page.querySelectorAll('img')]
      .filter((image) => decodeURIComponent(image.getAttribute('src') ?? '').includes(name))
      .map((image) => {
        const src = image.getAttribute('src') ?? '';
        const srcset = image.getAttribute('srcset');
        const swap = (after: string): IPageSwap => (isAfter) => {
          image.setAttribute('src', isAfter ? after : src);
          if (isAfter) image.removeAttribute('srcset');
          else if (srcset !== null) image.setAttribute('srcset', srcset);
        };
        return { element: image, swap };
      });
  }

  private textNodes(root: HTMLElement): Text[] {
    const walker = this.page.createTreeWalker(root, 4);
    const nodes: Text[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.data.trim() && !node.parentElement?.closest(PageText.SKIPPED)) nodes.push(node);
    }
    return nodes;
  }

  private static isAddress(value: string): boolean {
    return /^(https?:\/)?\/\S+\.[a-z0-9]{2,5}(\?\S*)?$/i.test(value);
  }

  private static numberOf(value: string): number | null {
    const plain = value.trim().replace(/[ \u00a0](?=\d{3})/g, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
  }
}
