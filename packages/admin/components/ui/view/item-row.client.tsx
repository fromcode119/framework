import { DragEvent, ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Dropdown } from '@/components/ui/view/dropdown.client';
import { RepeatRowGrip } from '@/components/ui/view/repeat-row-grip.client';
import { HorizontalAlign } from '@/components/ui/enums/horizontal-align.enum';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { IItemListItem } from '@/components/ui/interfaces/item-list-item.interface';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** One row of an `ItemList`: the handle it is moved by, its picture, its words, and a menu. Pressing it opens the item. */
export class ItemRow extends PureReactor {
  @prop declare item: IItemListItem;
  /** The list holds pictures, so a row without one keeps the place. */
  @prop declare pictures?: boolean;
  @prop declare moveLabel: string;
  @prop declare menu: IDropdownItem[];
  @prop declare dragging?: boolean;
  /** Where a dragged row would land: above or below this one. */
  @prop declare drop?: 'before' | 'after' | null;
  @prop declare onOpen?: () => void;
  /** The arrow key pressed on the handle; answers the row's new place. */
  @prop declare onKeyMove?: (key: string) => number | null;
  @prop declare onDragStart?: (event: DragEvent<HTMLLIElement>) => void;
  @prop declare onDragOver?: (event: DragEvent<HTMLLIElement>) => void;
  @prop declare onDrop?: (event: DragEvent<HTMLLIElement>) => void;
  @prop declare onDragEnd?: () => void;

  /** Only the handle drags, so text in the row can still be selected. */
  @state private held = false;
  @state private brokenPicture = '';

  @bound private onGrip(on: boolean): void {
    this.held = on;
  }

  private renderWords(name: string): ReactNode {
    const { title, text } = this.item;
    return (
      <span className={`${name}__text`}>
        <span className={`${name}__title`}>{title}</span>
        {text ? <span className={`${name}__line`}>{text}</span> : null}
      </span>
    );
  }

  private renderPicture(name: string): ReactNode {
    if (!this.pictures) return null;
    const { picture } = this.item;
    return (
      <span className={`${name}__picture`} aria-hidden="true">
        {picture && picture !== this.brokenPicture
          ? <img src={picture} alt="" loading="lazy" draggable={false} onError={() => { this.brokenPicture = picture; }} />
          : <FrameworkIcons.Image size={15} />}
      </span>
    );
  }

  render(): ReactNode {
    const name = AdminClass.of('item-row');
    const { item } = this;
    const inner = <>{this.renderPicture(name)}{this.renderWords(name)}</>;
    return (
      <li className={name} data-dragging={this.dragging ? 'true' : undefined} data-drop={this.drop ?? undefined}
        draggable={this.held && Boolean(this.onDragStart)} onDragStart={this.onDragStart} onDragOver={this.onDragOver} onDrop={this.onDrop} onDragEnd={this.onDragEnd}>
        {this.onKeyMove ? <RepeatRowGrip label={this.moveLabel} onMove={this.onKeyMove} onHover={this.onGrip} /> : null}
        {item.control
          ? <div className={`${name}__control`}>{item.control}</div>
          : <button type="button" className={`${name}__open`} onClick={this.onOpen}>{inner}</button>}
        {this.menu.length ? (
          <Dropdown align={HorizontalAlign.RIGHT} items={this.menu} trigger={
            <button type="button" className={`${name}__more`} aria-label={`${AdminI18n.t('common.more')}: ${item.title}`}><FrameworkIcons.More size={16} /></button>
          } />
        ) : null}
      </li>
    );
  }
}
