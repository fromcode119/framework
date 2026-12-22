import { IRecordsHubItem } from '@fromcode119/react';
import { SystemConstants } from '@fromcode119/core/client';
import { CollectionRecordLinksDeclaration } from '@/components/collection/edit/collection-record-links-declaration';
import { AdminApi } from '@/lib/api';
import { AdminApiPaths } from '@/lib/constants/admin-api-paths';

/**
 * The linked records of a list's rows. Every cell asks for its own row; the questions of one drawing are
 * sent together, so a page of fifty rows is one request and not fifty.
 */
export class RowLinksSource {
  private static readonly waiting = new Map<string, RowLinksSource>();

  private readonly records: Array<{ id: string; keys: Record<string, string> }> = [];

  private constructor(private readonly kind: string, private readonly part: string) {}

  private readonly answer: Promise<Record<string, IRecordsHubItem[]>> = Promise.resolve().then(() => this.send());

  /** Nothing when the row can state none of the keys the records are found by. */
  static async of(links: CollectionRecordLinksDeclaration | null, part: string): Promise<IRecordsHubItem[]> {
    if (!links) return [];
    const key = `${links.kind}:${part}`;
    const batch = RowLinksSource.waiting.get(key) ?? new RowLinksSource(links.kind, part);
    RowLinksSource.waiting.set(key, batch);
    batch.records.push({ id: links.recordId, keys: links.keys });
    return (await batch.answer)[links.recordId] ?? [];
  }

  private async send(): Promise<Record<string, IRecordsHubItem[]>> {
    RowLinksSource.waiting.delete(`${this.kind}:${this.part}`);
    const response = await AdminApi.post(AdminApiPaths.v(SystemConstants.API_PATH.SYSTEM.ADMIN_RECORD_LINKS), { kind: this.kind, part: this.part, records: this.records });
    return response?.rows ?? {};
  }
}
