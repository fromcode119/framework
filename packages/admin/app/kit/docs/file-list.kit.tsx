import { ReactNode } from 'react';
import { KitCopy } from '@/app/kit/kit-copy';
import { AdminServices } from '@/lib/admin-services';
import { FileList } from '@/components/ui/view/file-list.client';
import { FileListRow } from '@/components/ui/view/file-list-row.client';
import { DropdownItemVariant } from '@/components/ui/enums/dropdown-item-variant.enum';
import { IFileListItem } from '@/components/ui/interfaces/file-list-item.interface';
import { IMediaItem } from '@/components/media/interfaces/media-item.interface';
import { KitPlay } from '@/app/kit/view/kit-play.client';
import { KitDoc } from '@/app/kit/kit-doc';

/** FileList and FileListRow: several files, and one place to add more. */
export class FileListKit {
  private static t(key: string): string {
    return KitCopy.t(`docs.file-list.${key}`);
  }

  private static get sample(): IFileListItem[] {
    return [
      { id: '1', name: 'Handbook', facts: ['handbook-2027-final-with-corrections.pdf', '2.4 MB', FileListKit.t('limit')] },
      { id: '2', name: 'Templates', facts: ['templates.zip', '12 MB'] },
      { id: '3', name: 'Video course', facts: ['videos.example.com/course'], link: true },
    ];
  }

  /** Walks the bar to the end without sending anything anywhere. */
  private static async pretend(file: File, onPercent: (percent: number | null) => void): Promise<IMediaItem> {
    for (let percent = 0; percent <= 100; percent += 10) {
      onPercent(percent);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    if (/fail/i.test(file.name)) throw new Error('');
    return { id: `${file.name}-${file.lastModified}`, filename: file.name, originalName: file.name, url: '', mimeType: file.type, fileSize: file.size };
  }

  private static itemOf(item: IMediaItem): IFileListItem {
    const size = item.fileSize === undefined ? undefined : AdminServices.getInstance().formatter.formatSize(item.fileSize);
    return { id: String(item.id), name: item.originalName || item.filename, facts: [item.originalName || item.filename, size] };
  }

  private static list(initial: IFileListItem[], props: { disabled?: boolean } = {}): ReactNode {
    const t = FileListKit.t;
    return (
      <div className="fc-kitdoc__cell fc-kitdoc__cell--wide">
        <KitPlay initial={initial}>{(files: IFileListItem[], set) => (
          <FileList files={files} disabled={props.disabled} hint={t('hint')} upload={FileListKit.pretend}
            onAdd={(item) => set([...files, FileListKit.itemOf(item)])}
            onAddLink={() => set([...files, { id: `link-${files.length}`, name: 'Video course', facts: ['videos.example.com/course'], link: true }])}
            onReplace={(id, item) => set(files.map((file) => (file.id === id ? { ...FileListKit.itemOf(item), id, name: file.name } : file)))}
            menu={(file) => [{ label: t('remove'), variant: DropdownItemVariant.DANGER, onClick: () => set(files.filter((one) => one.id !== file.id)) }]} />
        )}</KitPlay>
      </div>
    );
  }

  private static row(file: IFileListItem, props: { percent?: number | null; onDismiss?: () => void } = {}): ReactNode {
    return <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><div className="fc-file-list"><ul className="fc-file-list__rows"><FileListRow file={file} {...props} /></ul></div></div>;
  }

  static doc(): KitDoc {
    const t = FileListKit.t;
    const file: IFileListItem = { id: '1', name: 'handbook.pdf' };
    return {
      slug: 'file-list', name: 'FileList and FileListRow', group: KitCopy.t('docs.fields-more.forms'),
      intro: t('intro'),
      from: "import { FileList, FileListRow } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('filled'), text: t('filledText'), demo: FileListKit.list(FileListKit.sample), code: '<FileList files={files} hint="Buyers see these names."\n  onAdd={add} onReplace={replace} onAddLink={addLink}\n  menu={(file) => [{ label: \'Remove\', onClick: () => remove(file.id) }]} />' },
        { title: t('empty'), text: t('tryText'), demo: FileListKit.list([]), code: '<FileList files={[]} onAdd={add} />' },
        { title: t('sending'), demo: FileListKit.row(file, { percent: 42 }), code: '<FileListRow file={file} percent={42} />' },
        { title: t('unknown'), demo: FileListKit.row(file, { percent: null }), code: '<FileListRow file={file} percent={null} />' },
        { title: t('failed'), demo: FileListKit.row({ ...file, error: t('failedSample') }, { onDismiss: () => undefined }), code: '<FileListRow file={{ …file, error: reason }} onDismiss={dismiss} />' },
        { title: t('problem'), demo: FileListKit.list([{ id: '1', name: 'Video course', link: true, error: t('problemSample') }]), code: "<FileList files={[{ id, name, link: true, error: 'The link has no address.' }]} … />" },
        { title: t('locked'), text: t('lockedText'), demo: FileListKit.list(FileListKit.sample, { disabled: true }), code: '<FileList disabled files={files} … />' },
      ],
      options: [
        { name: 'files', type: 'IFileListItem[]', does: t('optFiles') },
        { name: 'onAdd', type: '(item) => void', does: t('optAdd') },
        { name: 'onReplace', type: '(id, item) => void', does: t('optReplace') },
        { name: 'onAddLink', type: '() => void', does: t('optAddLink') },
        { name: 'menu', type: '(file) => IDropdownItem[]', does: t('optMenu') },
        { name: 'hint', type: 'ReactNode', does: t('optHint') },
        { name: 'accept', type: 'string', does: t('optAccept') },
        { name: 'privateFiles', type: 'boolean', initial: 'false', does: t('optPrivate') },
        { name: 'disabled', type: 'boolean', initial: 'false', does: t('optDisabled') },
        { name: 'upload', type: '(file, onPercent) => Promise<IMediaItem>', does: t('optUpload') },
        { name: 'percent', type: 'number | null', does: t('optPercent') },
        { name: 'onDismiss', type: '() => void', does: t('optDismiss') },
      ],
    };
  }
}
