import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminClass } from '@/lib/admin-class';
import { IChatThreadItem } from '@/components/ui/view/interfaces/chat-thread-item.interface';

/** The conversations a chat can go back to, newest first as the caller gives them. Removing asks nothing: the caller does. */
export class ChatThreadList extends PureReactor {
  @prop declare items: IChatThreadItem[];
  @prop declare activeId?: string;
  @prop declare onOpen: (id: string) => void;
  @prop declare onRemove?: (id: string) => void;
  /** The accessible name of a row's remove button. */
  @prop declare removeLabel?: string;
  /** Said when there are none yet. */
  @prop declare empty?: string;

  render(): ReactNode {
    const name = AdminClass.of('chat-threads');
    if (!this.items.length) return this.empty ? <p className={`${name}__empty`}>{this.empty}</p> : null;
    return (
      <ul className={name}>
        {this.items.map((item) => (
          <li key={item.id} className={`${name}__item${item.id === this.activeId ? ` ${name}__item--on` : ''}`}>
            <button type="button" className={`${name}__open`} aria-current={item.id === this.activeId || undefined} onClick={() => this.onOpen(item.id)}>
              <span className={`${name}__title`}>{item.title}</span>
              {item.note ? <span className={`${name}__note`}>{item.note}</span> : null}
            </button>
            {this.onRemove ? (
              <button type="button" className={`${name}__remove`} aria-label={`${this.removeLabel}: ${item.title}`} title={this.removeLabel} onClick={() => this.onRemove?.(item.id)}>
                <FrameworkIcons.Trash size={14} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }
}
