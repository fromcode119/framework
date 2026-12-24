import { PointerEvent, ReactNode, WheelEvent } from 'react';
import { Reactor, bound, prop, state } from '@fromcode119/react-class-components';
import { ValuePairs } from '@ai/chat/site/value-pairs';

/**
 * A glass over a framed page while a place on it is being chosen: it outlines what is under the pointer and
 * takes the press, so nothing on the page itself is pressed. Scrolling goes through to the page.
 */
export class PickLayer extends Reactor {
  private static readonly PIECES = 'h1,h2,h3,h4,h5,h6,p,li,a,button,img,td,th,label,figure,blockquote,[data-field]';
  private static readonly MOVED = 8;
  private static readonly LONGEST = 140;

  @prop declare frame: () => HTMLIFrameElement | null;
  @prop declare onPick: (text: string) => void;
  @prop declare onCancel: () => void;

  @state private box: { left: number; top: number; width: number; height: number } | null = null;
  private touch: { y: number; moved: boolean } | null = null;

  componentDidMount(): void {
    window.addEventListener('keydown', this.pressed);
  }

  componentWillUnmount(): void {
    window.removeEventListener('keydown', this.pressed);
  }

  @bound private pressed(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.onCancel();
  }

  private under(event: PointerEvent): { element: HTMLElement; scale: number } | null {
    const frame = this.frame();
    const page = frame?.contentDocument;
    if (!frame || !page) return null;
    const bounds = frame.getBoundingClientRect();
    const scale = bounds.width / frame.offsetWidth;
    const found = page.elementFromPoint((event.clientX - bounds.left) / scale, (event.clientY - bounds.top) / scale) as HTMLElement | null;
    const element = found?.closest<HTMLElement>(PickLayer.PIECES) ?? found;
    return element && element !== page.body && element !== page.documentElement ? { element, scale } : null;
  }

  @bound private moved(event: PointerEvent<HTMLDivElement>): void {
    if (this.touch) {
      const by = this.touch.y - event.clientY;
      if (this.touch.moved || Math.abs(by) > PickLayer.MOVED) {
        this.touch = { y: event.clientY, moved: true };
        this.frame()?.contentWindow?.scrollBy({ top: by, behavior: 'instant' });
      }
      return;
    }
    this.outline(event);
  }

  private outline(event: PointerEvent<HTMLDivElement>): void {
    const under = this.under(event);
    const frame = this.frame();
    if (!under || !frame) {
      this.box = null;
      return;
    }
    const rect = under.element.getBoundingClientRect();
    const [outer, inner] = [event.currentTarget.getBoundingClientRect(), frame.getBoundingClientRect()];
    this.box = {
      left: inner.left - outer.left + rect.left * under.scale, top: inner.top - outer.top + rect.top * under.scale,
      width: rect.width * under.scale, height: rect.height * under.scale,
    };
  }

  @bound private down(event: PointerEvent<HTMLDivElement>): void {
    this.touch = event.pointerType === 'touch' ? { y: event.clientY, moved: false } : null;
  }

  @bound private up(event: PointerEvent<HTMLDivElement>): void {
    const dragged = this.touch?.moved;
    this.touch = null;
    if (dragged) return;
    const under = this.under(event);
    const text = under && PickLayer.wordsOf(under.element);
    if (text) this.onPick(text);
  }

  @bound private wheeled(event: WheelEvent): void {
    this.box = null;
    this.frame()?.contentWindow?.scrollBy({ top: event.deltaY, left: event.deltaX, behavior: 'instant' });
  }

  /** What the person would call the thing: its words, or a picture's description. */
  private static wordsOf(element: HTMLElement): string {
    const picture = element.matches('img') ? element : element.querySelector('img');
    const text = ValuePairs.flat(element.innerText || element.textContent || '')
      || ValuePairs.flat(picture?.getAttribute('alt') || picture?.getAttribute('src')?.split(/[?#]/)[0].split('/').pop() || '');
    return text.length > PickLayer.LONGEST ? `${text.slice(0, PickLayer.LONGEST).trim()}…` : text;
  }

  render(): ReactNode {
    return (
      <div className="fc-page-pane__pick" onPointerMove={this.moved} onPointerDown={this.down} onPointerUp={this.up} onWheel={this.wheeled}>
        {this.box ? <i style={this.box} /> : null}
      </div>
    );
  }
}
