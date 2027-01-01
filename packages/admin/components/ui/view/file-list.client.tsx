import { DragEvent, ReactNode } from 'react';
import { Reactor, bound, prop, state } from '@fromcode119/react-class-components';
import { Button } from '@/components/ui/view/button.client';
import { DropArea } from '@/components/ui/view/drop-area.client';
import { FileListRow } from '@/components/ui/view/file-list-row.client';
import { EditSheetUnsaved } from '@/components/ui/view/edit-sheet-unsaved';
import { FileListUploader } from '@/components/ui/file-list-uploader';
import { MediaPicker } from '@/components/media/view/media-picker.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { IDropdownItem } from '@/components/ui/interfaces/dropdown-item.interface';
import { IFileListItem } from '@/components/ui/interfaces/file-list-item.interface';
import { IFileListUpload } from '@/components/ui/interfaces/file-list-upload.interface';
import { IMediaItem } from '@/components/media/interfaces/media-item.interface';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Several files, one row each, and one place to add more: drop them, or choose from the media library.
 *
 * It uploads what is dropped and shows how far each file has got; the caller is told only of files that
 * arrived (`onAdd`) or took another's place (`onReplace`), and keeps the list. What else can be done to a
 * file is the caller's menu. Inside an edit sheet, Save waits while a file is on its way.
 */
export class FileList extends Reactor {
  /** JSX props — the declared @prop fields, so call sites are type-checked without a <Props> generic. */
  declare props: Pick<FileList, 'files' | 'onAdd' | 'onReplace' | 'onAddLink' | 'menu' | 'hint' | 'accept' | 'privateFiles' | 'disabled' | 'upload'>;

  @prop declare files: IFileListItem[];
  @prop declare onAdd: (item: IMediaItem) => void;
  @prop declare onReplace?: (id: string, item: IMediaItem) => void;
  /** Offers "Add link" beside "Choose file". */
  @prop declare onAddLink?: () => void;
  /** The rows of a file's menu. */
  @prop declare menu?: (file: IFileListItem) => IDropdownItem[];
  /** A line under "Drop a file here": what is taken, who will see it. */
  @prop declare hint?: ReactNode;
  /** `image/*`, `.pdf`, …: what the media library offers. */
  @prop declare accept?: string;
  /** Dropped files are stored without a public address. */
  @prop declare privateFiles?: boolean;
  @prop declare disabled?: boolean;
  /** Sends one file; the media library when left out. */
  @prop declare upload?: (file: File, onPercent: (percent: number | null) => void) => Promise<IMediaItem>;

  @state private over = false;
  @state private uploads: IFileListUpload[] = [];
  /** Which file the library is open for; '' adds a new one, null is closed. */
  @state private picking: string | null = null;
  private sequence = 0;
  /** One file after another, so each `onAdd` sees the list the one before it left. */
  private queue: Promise<void> = Promise.resolve();

  @bound private onDragOver(event: DragEvent<HTMLDivElement>): void {
    // Without preventDefault the browser opens the dropped file and the page is gone.
    event.preventDefault();
    if (!this.disabled) this.over = true;
  }

  @bound private onDragLeave(event: DragEvent<HTMLDivElement>): void {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    this.over = false;
  }

  @bound private onDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    this.over = false;
    if (this.disabled) return;
    const files = Array.from(event.dataTransfer?.files ?? []);
    const waiting = files.map((file) => ({ id: `upload-${this.sequence += 1}`, name: file.name, size: file.size, percent: 0 }));
    this.setState((current: any) => ({ uploads: [...current.uploads, ...waiting] }));
    files.forEach((file, index) => { this.queue = this.queue.then(() => this.send(waiting[index].id, file)); });
  }

  private async send(id: string, file: File): Promise<void> {
    const send = this.upload ?? ((one: File, onPercent: (percent: number | null) => void) => FileListUploader.send(one, Boolean(this.privateFiles), onPercent));
    try {
      const item = await send(file, (percent) => this.change(id, { percent }));
      this.dismiss(id);
      this.onAdd(item);
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      this.change(id, { error: [AdminI18n.t('ui.fileList.failed'), reason].filter(Boolean).join(' ') });
    }
  }

  private change(id: string, patch: Partial<IFileListUpload>): void {
    this.setState((current: any) => ({ uploads: current.uploads.map((one: IFileListUpload) => (one.id === id ? { ...one, ...patch } : one)) }));
  }

  private dismiss(id: string): void {
    this.setState((current: any) => ({ uploads: current.uploads.filter((one: IFileListUpload) => one.id !== id) }));
  }

  @bound private choose(): void {
    this.picking = '';
  }

  @bound private closePicker(): void {
    this.picking = null;
  }

  @bound private onPicked(item: IMediaItem): void {
    const target = this.picking;
    this.picking = null;
    if (target) this.onReplace?.(target, item);
    else this.onAdd(item);
  }

  private renderRows(name: string): ReactNode {
    if (!this.files.length && !this.uploads.length) return null;
    return (
      <ul className={`${name}__rows`}>
        {this.files.map((file) => (
          <FileListRow key={file.id} file={file}
            onReplace={this.onReplace && !this.disabled && !file.link ? () => { this.picking = file.id; } : undefined}
            menu={this.disabled ? undefined : this.menu?.(file)} />
        ))}
        {this.uploads.map((one) => (one.error
          ? <FileListRow key={one.id} file={{ id: one.id, name: one.name, error: one.error }} onDismiss={() => this.dismiss(one.id)} />
          : <FileListRow key={one.id} file={{ id: one.id, name: one.name }} percent={one.percent} />))}
      </ul>
    );
  }

  render(): ReactNode {
    const name = AdminClass.of('file-list');
    const sending = this.uploads.some((one) => !one.error);
    return (
      <div className={name} {...(sending ? EditSheetUnsaved.mark(AdminI18n.t('ui.fileList.wait')) : {})}>
        {this.renderRows(name)}
        {this.disabled ? null : (
          <DropArea over={this.over} title={AdminI18n.t('ui.fileList.drop')} hint={this.hint}
            onDragEnter={this.onDragOver} onDragOver={this.onDragOver} onDragLeave={this.onDragLeave} onDrop={this.onDrop}
            action={(
              <span className={`${name}__add`}>
                {this.onAddLink ? <Button type="button" variant={ButtonVariant.GHOST} onClick={this.onAddLink}>{AdminI18n.t('ui.fileList.addLink')}</Button> : null}
                <Button type="button" variant={ButtonVariant.SECONDARY} onClick={this.choose}>{AdminI18n.t('ui.fileList.choose')}</Button>
              </span>
            )} />
        )}
        {this.picking !== null ? <MediaPicker onSelect={this.onPicked} onClose={this.closePicker} accept={this.accept} allowThemeAssets={false} /> : null}
      </div>
    );
  }
}
