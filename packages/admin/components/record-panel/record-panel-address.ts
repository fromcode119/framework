import { AdminCollectionUtils } from '@/lib/collection-utils';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IRecordPanelEntry } from '@/components/record-panel/interfaces/record-panel-entry.interface';

/**
 * Which records are open over the page, as the address says it: `?open=/a/b/1&open=/c/d/2`, the last one
 * on top. In the address, so a reload keeps them, a link shares them and Back closes the top one.
 *
 * Only the console's own records are read from it. Anything else in the parameter opens nothing.
 */
export class RecordPanelAddress {
  static readonly PARAM = 'open';

  /** Null when the address is not a record this console can draw. */
  static entry(href: string, collections: any[]): IRecordPanelEntry | null {
    const [path, search = ''] = String(href || '').split('#')[0].split('?');
    const person = `${AdminConstants.ROUTES.PEOPLE.ROOT}/`;
    if (path.startsWith(person)) {
      const id = path.slice(person.length);
      return /^\d+$/.test(id) ? { href, path, search, params: { id }, isPerson: true } : null;
    }
    const match = /^\/([\w-]+)\/([\w-]+)\/([\w-]+)$/.exec(path);
    if (!match || !AdminCollectionUtils.resolveCollection(collections || [], match[1], match[2])) return null;
    return { href, path, search, params: { pluginSlug: match[1], slug: match[2], id: match[3] }, isPerson: false };
  }

  static read(search: string, collections: any[]): IRecordPanelEntry[] {
    return new URLSearchParams(search).getAll(RecordPanelAddress.PARAM)
      .map((href) => RecordPanelAddress.entry(href, collections))
      .filter((entry): entry is IRecordPanelEntry => Boolean(entry));
  }

  /** The page's address with exactly these records open; the rest of its query stays. */
  static withOpen(pathname: string, search: string, hrefs: string[]): string {
    const query = new URLSearchParams(search);
    query.delete(RecordPanelAddress.PARAM);
    for (const href of hrefs) query.append(RecordPanelAddress.PARAM, href);
    const text = query.toString();
    return text ? `${pathname}?${text}` : pathname;
  }

  /** The list a record belongs to: its address without the record. */
  static listOf(path: string): string {
    return path.slice(0, path.lastIndexOf('/'));
  }
}
