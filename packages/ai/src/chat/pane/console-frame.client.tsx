import { ReactNode } from 'react';
import { PureReactor, Ref, bound, prop, ref } from '@fromcode119/react-class-components';
import { IPagePlace } from '@ai/chat/interfaces/page-place.interface';
import { PickLayer } from '@ai/chat/pane/pick-layer.client';

/** A page of the console itself, live: the record, the list or the setting an answer is about, its changed fields numbered. */
export class ConsoleFrame extends PureReactor {
  private static readonly TICK_MS = 500;
  private static readonly MARK = 'data-fc-place';

  @prop declare url: string;
  @prop declare name: string;
  @prop declare title: string;
  @prop declare places: IPagePlace[];
  @prop declare focus?: { number: number; at: number };
  @prop declare picking: boolean;
  @prop declare onPick: (text: string) => void;
  @prop declare onCancelPick: () => void;

  @ref private declare frame: Ref<HTMLIFrameElement>;
  private timer = 0;
  private shown = false;

  componentDidMount(): void {
    this.timer = window.setInterval(this.mark, ConsoleFrame.TICK_MS);
  }

  componentWillUnmount(): void {
    window.clearInterval(this.timer);
  }

  componentDidUpdate(previous: { focus?: { at: number }; url: string }): void {
    if (previous.url !== this.url) this.shown = false;
    if (this.focus && previous.focus?.at !== this.focus.at) this.reveal(this.focus.number);
  }

  /** The console draws its form after the page loads, and again whenever it reads the record. */
  @bound private mark(): void {
    const page = this.frame.current?.contentDocument;
    if (!page) return;
    for (const { field, number } of this.places) {
      const element = this.fieldOf(page, field);
      if (element && element.getAttribute(ConsoleFrame.MARK) !== String(number)) element.setAttribute(ConsoleFrame.MARK, String(number));
    }
    if (this.shown || !page.querySelector(`[${ConsoleFrame.MARK}]`)) return;
    this.shown = true;
    this.reveal(this.focus?.number ?? this.places[0].number);
  }

  private fieldOf(page: Document, field: string): Element | null {
    return page.querySelector(`[data-field="${CSS.escape(field.split(/[.[]/)[0])}"]`);
  }

  private reveal(number: number): void {
    this.frame.current?.contentDocument?.querySelector(`[${ConsoleFrame.MARK}="${number}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  private readonly frameNow = () => this.frame.current;

  render(): ReactNode {
    return (
      <div className="fc-page-pane__room">
        <iframe ref={this.frame} name={this.name} title={this.title} src={this.url} />
        {this.picking ? <PickLayer frame={this.frameNow} onPick={this.onPick} onCancel={this.onCancelPick} /> : null}
      </div>
    );
  }
}
