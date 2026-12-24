import { ReactNode } from 'react';
import { PureReactor, prop, ref, bound, Ref } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

/**
 * A conversation on a whole screen, and beside it what it is about.
 *
 * The conversations of the past (`side`) take the place of the messages while `sideOpen` is on, so there is
 * no column of them standing by. On a narrow screen only the conversation shows; `paneOpen` puts the other
 * half over it. With `start` nothing has been said yet, and the field stands in the middle with it.
 */
export class ChatFrame extends PureReactor {
  private static readonly FOLLOW_WITHIN = 120;
  /** Of what was said before it, left in sight over a tall message. */
  private static readonly ABOVE = 14;

  @prop declare head?: ReactNode;
  /** The messages. */
  @prop declare children?: ReactNode;
  /** What stands above the field of a conversation with no messages. */
  @prop declare start?: ReactNode;
  /** The field to write in. */
  @prop declare foot?: ReactNode;
  /** What stands under the field of a conversation with no messages. */
  @prop declare under?: ReactNode;
  /** The list of conversations. */
  @prop declare side?: ReactNode;
  @prop declare sideOpen?: boolean;
  /** What the conversation is about, on the other half of the screen: a `PagePane`. */
  @prop declare pane?: ReactNode;
  @prop declare paneOpen?: boolean;
  /** Changes when another conversation is opened, which is read from its end. */
  @prop declare threadKey?: string;

  @ref private declare scroller: Ref<HTMLDivElement>;
  private following = true;
  private stoodAt = 0;

  componentDidMount(): void {
    this.toEnd();
    // A picture in a message arrives after it and pushes the end down.
    const column = this.scroller.current?.firstElementChild;
    if (!column || typeof ResizeObserver === 'undefined') return;
    const grown = new ResizeObserver(() => { if (this.following) this.toEnd(); });
    grown.observe(column);
    this.onUnmount(() => grown.disconnect());
  }

  componentDidUpdate(previous: { threadKey?: string }): void {
    if (previous.threadKey !== this.threadKey) this.following = true;
    if (this.following) this.toEnd();
  }

  /** To the last message; to where it begins when it is taller than the screen. */
  private toEnd(): void {
    const box = this.scroller.current;
    const last = box?.firstElementChild?.lastElementChild as HTMLElement | null | undefined;
    if (!box || !last) return;
    const begins = box.scrollTop + last.getBoundingClientRect().top - box.getBoundingClientRect().top - ChatFrame.ABOVE;
    box.scrollTop = Math.min(box.scrollHeight - box.clientHeight, begins);
    this.stoodAt = box.scrollTop;
  }

  /** Somebody who scrolled up to read is not pulled down by the next answer. */
  @bound private scrolled(): void {
    const box = this.scroller.current;
    if (box) this.following = box.scrollTop >= this.stoodAt - 1 || box.scrollHeight - box.scrollTop - box.clientHeight < ChatFrame.FOLLOW_WITHIN;
  }

  render(): ReactNode {
    const name = AdminClass.of('chat');
    const state = [this.start ? 'start' : '', this.sideOpen ? 'side' : '', this.pane ? 'split' : '', this.paneOpen ? 'pane' : ''];
    return (
      <div className={[name, ...state.filter(Boolean).map((entry) => `${name}--${entry}`)].join(' ')}>
        <section className={`${name}__talk`}>
          {this.head ? <header className={`${name}__head`}>{this.head}</header> : null}
          {this.sideOpen ? <div className={`${name}__side`}>{this.side}</div> : null}
          <div className={`${name}__scroll`} ref={this.scroller} onScroll={this.scrolled}>
            <div className={`${name}__column`}>{this.start ?? this.children}</div>
          </div>
          <div className={`${name}__foot`}>{this.foot}{this.start ? this.under : null}</div>
        </section>
        {this.pane ? <aside className={`${name}__pane`}>{this.pane}</aside> : null}
      </div>
    );
  }
}
