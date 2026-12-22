import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IBackLink } from '@/components/collection/edit/interfaces/back-link.interface';
import { IBackLinkAnswer } from '@/components/collection/edit/interfaces/back-link-answer.interface';

/** The first few records one collection holds for a record, and how many there are in all. */
export class CollectionBackLinksSource {
  static readonly SHOWN = 5;

  /** Null when the reader's role may not list them: there is nothing to tell them. */
  static async load(link: IBackLink): Promise<IBackLinkAnswer | null> {
    const url = `${AdminConstants.ENDPOINTS.COLLECTIONS.BASE}/${encodeURIComponent(link.collection.slug)}`
      + `?${encodeURIComponent(link.field.name)}=${encodeURIComponent(link.value)}&limit=${CollectionBackLinksSource.SHOWN}`;
    try {
      const result: any = await AdminApi.get(url);
      return { link, docs: Array.isArray(result?.docs) ? result.docs : [], total: Number(result?.totalDocs) || 0, failed: '' };
    } catch (error: any) {
      return error?.status === 403 ? null : { link, docs: [], total: 0, failed: String(error?.message || error) };
    }
  }
}
