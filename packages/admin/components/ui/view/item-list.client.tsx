import { DragEvent, ReactNode } from 'react';
import { PureReactor, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Button } from '@/components/ui/view/button.client';
import { ItemRow } from '@/components/ui/view/item-row.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { IItemListItem } from '@/components/ui/interfaces/item-list-item.interface';
import { IItemListWords } from '@/components/ui/interfaces/item-list-words.interface';
import { AdminClass } from '@/lib/admin-class';

/**
 * Several things of one kind, one short row each: slides, questions, steps. Pressing a row opens it —
 * the caller shows that item's fields in the list's place, under an `ItemHead` — and an item that is a
 * single field is edited in its row. Rows are dragged by the handle, moved with the arrow keys on it,
 * or from the menu, which is how it is done on a phone.
 */
export class ItemList extends PureReactor {
  declare props: Pick<ItemList, 'label' | 'items' | 'words' | 'onOpen' | 'onMove' | 'onAdd' | 'menu' | 'pictures'>;

  @prop declare label: string;
  @prop declare items: IItemListItem[];
  @prop declare words: IItemListWords;
  @prop declare onOpen?: (index: number) => void;
  @prop declare onMove?: (from: number, to: number) => void;
  @prop declare onAdd?: () => void;
  /** What else can be done to an item, after "up" and "down". */
  @prop declare menu?: (index: number) => IDropdownItem[];
  @prop declare pictures?: boolean;

  @state private dragged: number | null = null;
  @state private over: number | null = null;

  private menuOf(index: number): IDropdownItem[] {
    const moves: IDropdownItem[] = [];
    if (this.onMove && index > 0) moves.push({ label: this.words.up, icon: <FrameworkIcons.Up size={14} />, onClick: () => this.onMove?.(index, index - 1) });
    if (this.onMove && index < this.items.length - 1) moves.push({ label: this.words.down, icon: <FrameworkIcons.Down size={14} />, onClick: () => this.onMove?.(index, index + 1) });
    return [...moves, ...(this.menu?.(index) ?? [])];
  }

  private keyMove(index: number, key: string): number | null {
    const to = key === 'ArrowUp' ? index - 1 : key === 'ArrowDown' ? index + 1 : index;
    if (to === index || to < 0 || to >= this.items.length) return null;
    this.onMove?.(index, to);
    return to;
  }

  private dropOf(index: number): 'before' | 'after' | null {
    if (this.dragged === null || this.over !== index || this.dragged === index) return null;
    return this.dragged > index ? 'before' : 'after';
  }

  private finish(event: DragEvent<HTMLLIElement>, index: number): void {
    if (this.dragged === null) return;
    event.preventDefault();
    if (this.dragged !== index) this.onMove?.(this.dragged, index);
    this.reset();
  }

  private reset(): void {
    this.dragged = null;
    this.over = null;
  }

  render(): ReactNode {
    const name = AdminClass.of('item-list');
    const { items, words, onMove } = this;
    const movable = Boolean(onMove) && items.length > 1;
    return (
      <div className={name} role="group" aria-label={this.label}>
        <div className={`${name}__head`}>
          <span className="fc-field-label">{this.label}</span>
          {this.onAdd ? <Button type="button" variant={ButtonVariant.SECONDARY} size={FieldSize.SM} onClick={this.onAdd} icon={<FrameworkIcons.Plus size={13} />}>{words.add}</Button> : null}
        </div>
        {items.length ? (
          <ul className={`${name}__rows fc-repeat__rows`}>
            {items.map((item, index) => (
              <ItemRow key={item.id} item={item} pictures={this.pictures} moveLabel={words.move} menu={this.menuOf(index)}
                dragging={this.dragged === index} drop={this.dropOf(index)}
                onOpen={() => this.onOpen?.(index)}
                onKeyMove={movable ? (key: string) => this.keyMove(index, key) : undefined}
                onDragStart={movable ? () => { this.dragged = index; } : undefined}
                onDragOver={(event: DragEvent<HTMLLIElement>) => { if (this.dragged === null) return; event.preventDefault(); this.over = index; }}
                onDrop={(event: DragEvent<HTMLLIElement>) => this.finish(event, index)}
                onDragEnd={() => this.reset()} />
            ))}
          </ul>
        ) : <p className={`${name}__none`}>{words.none}</p>}
      </div>
    );
  }
}
