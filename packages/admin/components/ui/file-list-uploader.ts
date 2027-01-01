import { AdminApi } from '@/lib/api';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminServices } from '@/lib/admin-services';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IMediaItem } from '@/components/media/interfaces/media-item.interface';

/** Sends one file to the media library and says how far it has got. */
export class FileListUploader {
  /** `isPrivate`: stored without a public address from the start, so there is never one to leak. */
  static async send(file: File, isPrivate: boolean, onPercent: (percent: number | null) => void): Promise<IMediaItem> {
    const form = new FormData();
    // Before the file: the server reads the fields in the order they arrive.
    if (isPrivate) form.append('visibility', 'private');
    form.append('file', file);
    const saved = await AdminApi.upload(AdminConstants.ENDPOINTS.MEDIA.UPLOAD, form, { onProgress: (state) => onPercent(state.percent) }).catch(FileListUploader.refuse);
    return { ...saved, id: String(saved.id), url: String(saved.url ?? '') };
  }

  /** Too large is the one refusal a person can act on, so it names the size in their language. */
  private static refuse(error: any): never {
    const most = Number(error?.data?.maxBytes);
    if (!(most > 0)) throw error;
    throw new Error(AdminI18n.t('ui.fileList.tooLarge', { size: AdminServices.getInstance().formatter.formatSize(most) }));
  }
}
