import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Dropdown } from '@/components/ui/view/dropdown.client';
import { HorizontalAlign } from '@/components/ui/enums/horizontal-align.enum';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** The line above one opened item of an `ItemList`: back to the list, which item this is, the ones beside it, and its menu. */
export class ItemHead extends PureReactor {
  declare props: Pick<ItemHead, 'back' | 'onBack' | 'title' | 'onPrevious' | 'onNext' | 'menu'>;

  /** The name of the list it goes back to. */
  @prop declare back: string;
  @prop declare onBack: () => void;
  /** "Slide 2 of 3". */
  @prop declare title: string;
  /** Left out on the first item; the button stays, switched off. */
  @prop declare onPrevious?: () => void;
  @prop declare onNext?: () => void;
  @prop declare menu?: IDropdownItem[];

  render(): ReactNode {
    const name = AdminClass.of('item-head');
    const more = AdminI18n.t('common.more');
    return (
      <div className={name}>
        <button type="button" className={`${name}__back`} onClick={this.onBack}><FrameworkIcons.Left size={16} /><span>{this.back}</span></button>
        <span className={`${name}__title`} aria-live="polite">{this.title}</span>
        <span className={`${name}__tools`}>
          <button type="button" className={`${name}__tool`} disabled={!this.onPrevious} onClick={() => this.onPrevious?.()} aria-label={AdminI18n.t('ui.lightbox.previous')}><FrameworkIcons.Left size={16} /></button>
          <button type="button" className={`${name}__tool`} disabled={!this.onNext} onClick={() => this.onNext?.()} aria-label={AdminI18n.t('ui.lightbox.next')}><FrameworkIcons.Right size={16} /></button>
          {this.menu?.length ? (
            <Dropdown align={HorizontalAlign.RIGHT} items={this.menu} trigger={<button type="button" className={`${name}__tool`} aria-label={more}><FrameworkIcons.More size={16} /></button>} />
          ) : null}
        </span>
      </div>
    );
  }
}
