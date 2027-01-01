import { ReactNode } from 'react';
import { PureReactor, Platform, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Button } from '@/components/ui/view/button.client';
import { Dropdown } from '@/components/ui/view/dropdown.client';
import { ProgressBar } from '@/components/ui/view/progress-bar.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { HorizontalAlign } from '@/components/ui/enums/horizontal-align.enum';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { IFileListItem } from '@/components/ui/interfaces/file-list-item.interface';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * One file: what it is called, a line of facts, "Replace", and a menu for the rest. The same row shows a
 * file on its way in (`percent`) and one that did not arrive (`error` on the file, `onDismiss`).
 *
 * On a phone the name needs the width, so "Replace" is the first row of the menu there.
 */
export class FileListRow extends PureReactor {
  @prop declare file: IFileListItem;
  @prop declare onReplace?: () => void;
  @prop declare menu?: IDropdownItem[];
  /** The file is on its way: 0–100, or null while the length is not known. */
  @prop declare percent?: number | null;
  /** Takes a file that did not arrive off the list. */
  @prop declare onDismiss?: () => void;

  private static get narrow(): boolean {
    return Platform.isBrowser && window.matchMedia('(max-width: 639.98px)').matches;
  }

  private get items(): IDropdownItem[] {
    const own = this.menu ?? [];
    if (!this.onReplace || !FileListRow.narrow) return own;
    return [{ label: AdminI18n.t('ui.fileList.replace'), icon: <FrameworkIcons.Refresh size={14} />, onClick: this.onReplace }, ...own];
  }

  private renderLine(name: string): ReactNode {
    if (this.percent !== undefined) {
      return (
        <span className={`${name}__sending`}>
          <ProgressBar value={this.percent} />
          {this.percent === null ? null : <span className={`${name}__percent`}>{this.percent}%</span>}
        </span>
      );
    }
    if (this.file.error) return <span className={`${name}__error`} role="alert">{this.file.error}</span>;
    const facts = (this.file.facts ?? []).filter(Boolean);
    if (!facts.length) return null;
    return <span className={`${name}__facts`}>{facts.map((fact, index) => <span key={index} title={fact}>{fact}</span>)}</span>;
  }

  render(): ReactNode {
    const name = AdminClass.of('file-row');
    const { file, onReplace, onDismiss } = this;
    const items = this.items;
    return (
      <li className={name} data-failed={file.error ? 'true' : undefined}>
        <span className={`${name}__icon`} aria-hidden="true">{file.link ? <FrameworkIcons.Link size={15} /> : <FrameworkIcons.File size={15} />}</span>
        <span className={`${name}__text`}>
          <span className={`${name}__name`} title={file.name}>{file.name}</span>
          {this.renderLine(name)}
        </span>
        <span className={`${name}__actions`}>
          {onReplace ? <span className={`${name}__replace`}><Button type="button" variant={ButtonVariant.SECONDARY} size={FieldSize.SM} onClick={onReplace}>{AdminI18n.t('ui.fileList.replace')}</Button></span> : null}
          {items.length ? (
            <Dropdown align={HorizontalAlign.RIGHT} items={items} trigger={
              <button type="button" className={`${name}__more`} aria-label={`${AdminI18n.t('common.more')}: ${file.name}`}><FrameworkIcons.More size={16} /></button>
            } />
          ) : null}
          {onDismiss ? <Button type="button" variant={ButtonVariant.SECONDARY} size={FieldSize.SM} onClick={onDismiss}>{AdminI18n.t('common.remove')}</Button> : null}
        </span>
      </li>
    );
  }
}
