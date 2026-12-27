import { KeyboardEvent, ReactNode } from 'react';
import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

/**
 * Several views of one thing, one shown at a time: the row of names that chooses between them.
 *
 * The caller holds which one is on (`value`) and draws the chosen view itself — this is only the row,
 * so the same control heads a card, a dialog or a page. Left and right move the choice, as a row of
 * tabs is expected to; a disabled one is skipped. The look is `admin.css` (`fc-tabs`, `fc-tab`).
 */
export class Tabs extends PureReactor {
  /** `count` prints a number after the name; `icon` a glyph before it; `end` starts the tabs that stand at the far end of the row. */
  @prop declare tabs: Array<{ id: string; label: ReactNode; disabled?: boolean; count?: number; icon?: ReactNode; end?: boolean }>;
  /** `bar` heads a page, with a line under it; `second` is the level under a bar. More tabs than fit go to a second line. `side` stands them one under another beside what they choose, for a long set of names. */
  @prop declare variant?: 'bar' | 'second' | 'side';
  @prop declare value: string;
  @prop declare onChange: (id: string) => void;
  @prop declare className?: string;
  /** What the row is a choice of, for a screen reader. */
  @prop declare label?: string;

  @bound private onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const forward = event.key === 'ArrowRight' || (this.variant === 'side' && event.key === 'ArrowDown');
    const back = event.key === 'ArrowLeft' || (this.variant === 'side' && event.key === 'ArrowUp');
    if (!forward && !back) return;
    const usable = this.tabs.filter((tab) => !tab.disabled);
    const at = usable.findIndex((tab) => tab.id === this.value);
    if (at < 0 || usable.length < 2) return;
    event.preventDefault();
    const step = forward ? 1 : -1;
    const next = usable[(at + step + usable.length) % usable.length];
    this.onChange(next.id);
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)');
    buttons[(at + step + usable.length) % usable.length]?.focus();
  }

  render(): ReactNode {
    const tab = AdminClass.of('tab');
    const looks = { bar: ` ${AdminClass.of('tabbar')}`, second: ` ${AdminClass.of('tabbar')} ${AdminClass.of('tabbar--second')}`, side: ` ${AdminClass.of('tabs--side')}` };
    const look = this.variant ? looks[this.variant] : '';
    return (
      <div className={`${AdminClass.of('tabs')}${look} ${this.className ?? ''}`} role="tablist" aria-orientation={this.variant === 'side' ? 'vertical' : undefined} aria-label={this.label} onKeyDown={this.onKeyDown}>
        {this.tabs.map((item) => {
          const on = item.id === this.value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              disabled={item.disabled}
              className={`${tab}${on ? ` ${tab}--on` : ''}${item.end ? ` ${tab}--end` : ''}`}
              onClick={() => this.onChange(item.id)}
            >
              {item.icon}
              {item.label}
              {item.count === undefined ? null : <span className={`${tab}__count`}>{item.count}</span>}
            </button>
          );
        })}
      </div>
    );
  }
}
