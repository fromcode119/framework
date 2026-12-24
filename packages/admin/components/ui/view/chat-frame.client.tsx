import { ReactNode } from 'react';
import { PureReactor, prop, ref, bound, Ref } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

/**
 * A conversation on a whole screen: the conversations beside it, the messages, and the field under them.
 *
 * On a phone it shows ONE of the two, the list or the conversation, and `sideOpen` says which. With
 * `start` nothing has been said yet, and the field stands in the middle of the page with it.
 */
export class ChatFrame extends PureReactor {
  private static readonly FOLLOW_WITHIN = 120;

  @prop declare side: ReactNode;
  @prop declare sideOpen: boolean;
  @prop declare head?: ReactNode;
  /** The messages. */
  @prop declare children?: ReactNode;
  /** What stands above the field of a conversation with no messages. */
  @prop declare start?: ReactNode;
  /** The field to write in. */
  @prop declare foot?: ReactNode;
  /** What stands under the field of a conversation with no messages. */
  @prop declare under?: ReactNode;
  /** Changes when another conversation is opened, which is read from its end. */
  @prop declare threadKey?: string;

  @ref private declare scroller: Ref<HTMLDivElement>;
  private following = true;

  componentDidMount(): void {
    this.toEnd();
  }

  componentDidUpdate(previous: { threadKey?: string }): void {
    if (previous.threadKey !== this.threadKey) this.following = true;
    if (this.following) this.toEnd();
  }

  private toEnd(): void {
    const box = this.scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }

  /** Somebody who scrolled up to read is not pulled down by the next answer. */
  @bound private scrolled(): void {
    const box = this.scroller.current;
    if (box) this.following = box.scrollHeight - box.scrollTop - box.clientHeight < ChatFrame.FOLLOW_WITHIN;
  }

  render(): ReactNode {
    const name = AdminClass.of('chat');
    return (
      <div className={`${name}${this.sideOpen ? ` ${name}--side` : ''}${this.start ? ` ${name}--start` : ''}`}>
        <aside className={`${name}__side`}>{this.side}</aside>
        <section className={`${name}__main`}>
          {this.head ? <header className={`${name}__head`}>{this.head}</header> : null}
          <div className={`${name}__scroll`} ref={this.scroller} onScroll={this.scrolled}>
            <div className={`${name}__column`}>{this.start ?? this.children}</div>
          </div>
          <div className={`${name}__foot`}>
            <div className={`${name}__column`}>{this.foot}{this.start ? this.under : null}</div>
          </div>
        </section>
      </div>
    );
  }
}
