import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ArrowRight } from 'lucide-react';
import { AdminClass } from '@/lib/admin-class';

/** A few things to ask, for a conversation that has not begun. Pressing one is the same as writing it. */
export class ChatSuggestions extends PureReactor {
  @prop declare items: string[];
  @prop declare onPick: (text: string) => void;

  render(): ReactNode {
    const name = AdminClass.of('chat-suggestions');
    return (
      <div className={name}>
        {this.items.map((item) => <button key={item} type="button" className={`${name}__item`} onClick={() => this.onPick(item)}><ArrowRight size={20} aria-hidden />{item}</button>)}
      </div>
    );
  }
}
