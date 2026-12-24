import { ReactNode } from 'react';
import { Reactor, Ref, bound, prop, ref, state } from '@fromcode119/react-class-components';
import { AiText } from '@ai/i18n/ai-text';
import { IPagePlace } from '@ai/chat/interfaces/page-place.interface';
import { IShownPage } from '@ai/chat/interfaces/shown-page.interface';
import { PickLayer } from '@ai/chat/pane/pick-layer.client';
import { PageMarks } from '@ai/chat/site/page-marks';
import { PageText } from '@ai/chat/site/page-text';
import { SitePages } from '@ai/chat/site/site-pages';

/**
 * A page of the site, as the site sent it, with the changed places numbered on it.
 *
 * No script of the page runs here. A page needs the room a computer gives it, so in a narrower half of the
 * screen it is shown smaller, not squeezed; the phone view is the real width of a phone.
 */
export class SiteFrame extends Reactor {
  private static readonly DESKTOP = 1180;
  private static readonly PHONE = 390;
  /** How far down a piece of the page the changed place stands: clear of the button under it. */
  private static readonly PIECE_AT = 0.4;
  private static readonly TICK_MS = 400;

  @prop declare page: IShownPage;
  @prop declare places: IPagePlace[];
  /** The page as it will read, instead of as it reads now. */
  @prop declare after: boolean;
  @prop declare done: boolean;
  @prop declare phone: boolean;
  @prop declare focus?: { number: number; at: number };
  @prop declare picking: boolean;
  @prop declare onPick: (text: string) => void;
  @prop declare onCancelPick: () => void;
  /** A link on the page was pressed. */
  @prop declare onGo: (path: string) => void;
  /** Only a look at the changed place: nothing in it can be pressed. */
  @prop declare still?: boolean;

  @ref private declare room: Ref<HTMLDivElement>;
  @ref private declare frame: Ref<HTMLIFrameElement>;
  @state private scale = 0;
  /** Of a piece of the page: how far it is moved up, so the changed place is what shows. */
  @state private shift = 0;
  @state private below: number[] = [];
  private text: PageText | null = null;
  private marks: PageMarks | null = null;
  private timer = 0;
  private sizes: ResizeObserver | null = null;

  componentDidMount(): void {
    this.sizes = new ResizeObserver(this.measure);
    this.sizes.observe(this.room.current!);
    this.measure();
    this.timer = window.setInterval(this.tick, SiteFrame.TICK_MS);
  }

  componentWillUnmount(): void {
    this.sizes?.disconnect();
    window.clearInterval(this.timer);
  }

  componentDidUpdate(previous: { after: boolean; phone: boolean; focus?: { at: number } }): void {
    if (previous.phone !== this.phone) this.measure();
    if (previous.after !== this.after) {
      this.text?.show(this.after);
      this.marks?.place();
    }
    if (this.focus && previous.focus?.at !== this.focus.at) this.marks?.reveal(this.focus.number, true);
  }

  @bound private measure(): void {
    const width = this.room.current?.clientWidth ?? 0;
    if (!width) return;
    const wanted = this.phone || this.still || window.innerWidth < SiteFrame.DESKTOP / 1.5 ? Math.min(width, SiteFrame.PHONE * 1.2) : SiteFrame.DESKTOP;
    this.scale = Math.min(1, (this.phone ? Math.min(width, SiteFrame.PHONE) : width) / wanted);
  }

  @bound private tick(): void {
    this.marks?.place();
    if (this.still) {
      const middle = this.marks?.middle();
      const height = this.room.current?.clientHeight ?? 0;
      if (middle !== null && middle !== undefined) this.shift = Math.round(Math.min(0, height * SiteFrame.PIECE_AT - middle * this.scale));
      return;
    }
    const below = this.marks?.below() ?? [];
    if (below.join() !== this.below.join()) this.below = below;
  }

  @bound private loaded(): void {
    const page = this.frame.current?.contentDocument;
    if (!page?.body) return;
    this.text = new PageText(page, this.places);
    this.text.show(this.after);
    this.marks = new PageMarks(page, this.text.places, { done: this.done, scale: this.scale || 1 });
    page.addEventListener('click', this.clicked);
    this.marks.reveal(this.focus?.number, false);
    if (this.still) this.marks.reveal([...this.text.places.keys()][0], false);
    this.tick();
  }

  @bound private clicked(event: MouseEvent): void {
    event.preventDefault();
    const link = (event.target as Element).closest?.(`a[${SitePages.LINK}]`);
    if (!link) return;
    const target = new URL(link.getAttribute(SitePages.LINK)!, this.page.url);
    const here = new URL(this.page.url);
    if (target.origin === here.origin && target.pathname !== here.pathname) this.onGo(target.pathname);
  }

  @bound private showBelow(): void {
    this.marks?.reveal(this.below[0], true);
  }

  private readonly frameNow = () => this.frame.current;

  render(): ReactNode {
    return (
      <div className="fc-page-pane__room" ref={this.room} style={{ '--fc-page-scale': this.scale || 1, '--fc-page-shift': `${this.shift}px` } as React.CSSProperties}>
        {this.scale ? <iframe ref={this.frame} title={this.page.title} srcDoc={this.page.html} sandbox="allow-same-origin" tabIndex={this.still ? -1 : undefined} onLoad={this.loaded} /> : null}
        {this.picking ? <PickLayer frame={this.frameNow} onPick={this.onPick} onCancel={this.onCancelPick} /> : null}
        {this.below.length && !this.still && !this.picking ? (
          <button type="button" className="fc-page-pane__below" onClick={this.showBelow}><i>{this.below[0]}</i>{AiText.t('ai.below')}</button>
        ) : null}
      </div>
    );
  }
}
