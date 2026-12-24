import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

/** One message: the person's own in a bubble at the end of the line, the answer as plain text across the column. */
export class ChatMessage extends PureReactor {
  /** The person's own message. */
  @prop declare mine?: boolean;
  /** An answer that is being worked on: its text moves gently until it comes. */
  @prop declare pending?: boolean;
  @prop declare children?: ReactNode;
  /** What belongs to the message and stands under its text: change cards, a button. */
  @prop declare below?: ReactNode;

  render(): ReactNode {
    const name = AdminClass.of('chat-message');
    return (
      <article className={`${name}${this.mine ? ` ${name}--mine` : ''}${this.pending ? ` ${name}--pending` : ''}`} role={this.pending ? 'status' : undefined}>
        {this.children ? <div className={`${name}__text`}>{this.children}</div> : null}
        {this.below ? <div className={`${name}__below`}>{this.below}</div> : null}
      </article>
    );
  }
}
