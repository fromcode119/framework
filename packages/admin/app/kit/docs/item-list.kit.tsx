import { ReactNode } from 'react';
import { FrameworkIcons } from '@fromcode119/react';
import { KitCopy } from '@/app/kit/kit-copy';
import { ItemHead } from '@/components/ui/view/item-head.client';
import { ItemList } from '@/components/ui/view/item-list.client';
import { IItemListItem } from '@/components/ui/interfaces/item-list-item.interface';
import { IItemListWords } from '@/components/ui/interfaces/item-list-words.interface';
import { KitPlay } from '@/app/kit/view/kit-play.client';
import { KitDoc } from '@/app/kit/kit-doc';

/** ItemList and ItemHead: several things of one kind, a short row each, and the line above the opened one. */
export class ItemListKit {
  private static t(key: string): string {
    return KitCopy.t(`docs.item-list.${key}`);
  }

  private static picture(fill: string): string {
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="100%" height="100%" fill="${fill}"/></svg>`)}`;
  }

  private static get words(): IItemListWords {
    const t = ItemListKit.t;
    return { add: t('add'), none: t('none'), move: t('move'), up: t('up'), down: t('down') };
  }

  private static get slides(): IItemListItem[] {
    const t = ItemListKit.t;
    return [
      { id: '1', title: t('first'), text: t('firstText'), picture: ItemListKit.picture('#0f766e') },
      { id: '2', title: t('second'), text: t('secondText'), picture: ItemListKit.picture('#b45309') },
      { id: '3', title: t('third'), picture: '' },
    ];
  }

  private static moved(items: IItemListItem[], from: number, to: number): IItemListItem[] {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  }

  private static list(initial: IItemListItem[], pictures: boolean): ReactNode {
    const t = ItemListKit.t;
    return (
      <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><KitPlay initial={initial}>{(items: IItemListItem[], set) => (
        <ItemList label={t('label')} items={items} words={ItemListKit.words} pictures={pictures} onOpen={() => undefined}
          onMove={(from, to) => set(ItemListKit.moved(items, from, to))}
          onAdd={() => set([...items, { id: `new-${items.length}`, title: t('added') }])}
          menu={(index) => [{ label: t('remove'), icon: <FrameworkIcons.Trash size={14} />, onClick: () => set(items.filter((_, at) => at !== index)) }]} />
      )}</KitPlay></div>
    );
  }

  private static head(): ReactNode {
    const t = ItemListKit.t;
    return (
      <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><KitPlay initial={2}>{(at: number, set) => (
        <ItemHead back={t('label')} onBack={() => undefined} title={`${at} / 3`} onPrevious={at > 1 ? () => set(at - 1) : undefined} onNext={at < 3 ? () => set(at + 1) : undefined} />
      )}</KitPlay></div>
    );
  }

  static doc(): KitDoc {
    const t = ItemListKit.t;
    return {
      slug: 'item-list', name: 'ItemList', group: KitCopy.t('docs.fields-more.forms'),
      intro: t('intro'),
      from: "import { ItemList, ItemHead } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('pictures'), text: t('picturesText'), demo: ItemListKit.list(ItemListKit.slides, true), code: '<ItemList label="Slides" items={slides} words={words} pictures\n  onOpen={open} onMove={move} onAdd={add} menu={(index) => [{ label: \'Delete\', onClick }]} />' },
        { title: t('plain'), demo: ItemListKit.list(ItemListKit.slides, false), code: '<ItemList label="Questions" items={questions} words={words} onOpen={open} onMove={move} onAdd={add} />' },
        { title: t('empty'), demo: ItemListKit.list([], false), code: '<ItemList label="Slides" items={[]} words={words} onAdd={add} />' },
        { title: t('opened'), text: t('openedText'), demo: ItemListKit.head(), code: '<ItemHead back="Slides" onBack={close} title="2 / 3" onPrevious={previous} onNext={next} menu={menu} />' },
      ],
      options: [
        { name: 'items', type: 'IItemListItem[]', does: t('optItems') },
        { name: 'words', type: 'IItemListWords', does: t('optWords') },
        { name: 'pictures', type: 'boolean', initial: 'false', does: t('optPictures') },
        { name: 'onOpen', type: '(index) => void', does: t('optOpen') },
        { name: 'onMove', type: '(from, to) => void', does: t('optMove') },
        { name: 'onAdd', type: '() => void', does: t('optAdd') },
        { name: 'menu', type: '(index) => IDropdownItem[]', does: t('optMenu') },
      ],
    };
  }
}
