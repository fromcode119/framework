import { ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Button } from '@/components/ui/view/button.client';
import { Dropdown } from '@/components/ui/view/dropdown.client';
import { Input } from '@/components/ui/view/input.client';
import { MediaPicker } from '@/components/media/view/media-picker.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { DropdownItemVariant } from '@/components/ui/enums/dropdown-item-variant.enum';
import { HorizontalAlign } from '@/components/ui/enums/horizontal-align.enum';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { IMediaItem } from '@/components/media/interfaces/media-item.interface';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * One picture or video kept by its address: how it looks, what the file is called and where it comes
 * from, and one button to change it. Typing an address is in the menu, for a file that lives elsewhere.
 */
export class PictureField extends PureReactor {
  declare props: Pick<PictureField, 'label' | 'value' | 'src' | 'name' | 'fact' | 'video' | 'onPick' | 'onAddress' | 'onRemove' | 'accept' | 'allowThemeAssets'>;

  @prop declare label?: string;
  /** What is stored; '' when nothing is chosen. */
  @prop declare value: string;
  /** Where the file can be looked at, when that is not the stored value itself. */
  @prop declare src?: string;
  @prop declare name?: string;
  /** Where the file lives: "Comes with the theme". */
  @prop declare fact?: string;
  @prop declare video?: boolean;
  @prop declare onPick: (item: IMediaItem) => void;
  @prop declare onAddress?: (address: string) => void;
  @prop declare onRemove: () => void;
  @prop declare accept?: string;
  @prop declare allowThemeAssets?: boolean;

  @state private picking = false;
  @state private typing = false;
  /** The address that did not load: a new one gets its own chance. */
  @state private broken = '';

  private get address(): string {
    return this.src || this.value;
  }

  private get menu(): IDropdownItem[] {
    const items: IDropdownItem[] = [];
    if (this.onAddress) items.push({ label: AdminI18n.t('ui.picture.address'), icon: <FrameworkIcons.Link size={14} />, onClick: () => { this.typing = true; } });
    if (this.value) items.push({ label: AdminI18n.t('common.remove'), icon: <FrameworkIcons.Trash size={14} />, variant: DropdownItemVariant.DANGER, onClick: this.onRemove });
    return items;
  }

  @bound private choose(): void {
    this.picking = true;
  }

  @bound private picked(item: IMediaItem): void {
    this.picking = false;
    this.typing = false;
    this.onPick(item);
  }

  private renderLook(name: string): ReactNode {
    const address = this.address;
    if (!this.value || this.broken === address) return <span className={`${name}__look`} aria-hidden="true"><FrameworkIcons.Image size={18} /></span>;
    const failed = () => { this.broken = address; };
    return (
      <span className={`${name}__look`}>
        {this.video ? <video src={address} muted playsInline preload="metadata" onError={failed} /> : <img src={address} alt="" onError={failed} />}
      </span>
    );
  }

  render(): ReactNode {
    const name = AdminClass.of('picture-field');
    const words = this.value
      ? <><span className={`${name}__name`} title={this.value}>{this.name || this.value}</span>{this.broken === this.address ? <span className={`${name}__problem`} role="alert">{AdminI18n.t('ui.picture.broken')}</span> : this.fact ? <span className={`${name}__fact`}>{this.fact}</span> : null}</>
      : <span className={`${name}__fact`}>{AdminI18n.t('ui.picture.none')}</span>;
    return (
      <div className="fc-field-stack" role="group" aria-label={this.label}>
        {this.label ? <span className="fc-field-label">{this.label}</span> : null}
        <div className={name}>
          {this.renderLook(name)}
          <span className={`${name}__text`}>{words}</span>
          <span className={`${name}__actions`}>
            <Button type="button" variant={ButtonVariant.SECONDARY} onClick={this.choose}>{AdminI18n.t(this.value ? 'ui.fileList.replace' : 'ui.picture.choose')}</Button>
            {this.menu.length ? (
              <Dropdown align={HorizontalAlign.RIGHT} items={this.menu} trigger={<button type="button" className={`${name}__more`} aria-label={[AdminI18n.t('common.more'), this.label].filter(Boolean).join(': ')}><FrameworkIcons.More size={16} /></button>} />
            ) : null}
          </span>
        </div>
        {this.typing && this.onAddress ? (
          <Input autoFocus value={this.value} placeholder="https://" aria-label={AdminI18n.t('ui.picture.address')}
            onChange={(event) => this.onAddress?.(event.target.value)} onBlur={() => { this.typing = false; }} />
        ) : null}
        {this.picking ? <MediaPicker value={this.value} accept={this.accept} allowThemeAssets={this.allowThemeAssets} onSelect={this.picked} onClose={() => { this.picking = false; }} /> : null}
      </div>
    );
  }
}
