import { SystemConstants } from '@core/constants/system.constants';
import { TenantArchiveReader } from '@core/tenant/provisioning/tenant-archive-reader';

/**
 * Whether the look an archived site gave its console exists on this platform. Without it the console opens
 * in the default look and says nothing, so the preview does.
 */
export class TenantImportAppearanceCheck {
  /** Always there: it is part of the console itself. */
  private static readonly BUILT_IN = 'default';

  static async warning(reader: TenantArchiveReader, installed: ReadonlySet<string>): Promise<string | null> {
    const slug = reader.manifest.tenant?.appearance || await TenantImportAppearanceCheck.chosenBySite(reader);
    if (!slug || slug === TenantImportAppearanceCheck.BUILT_IN || installed.has(slug)) return null;
    return `Admin appearance "${slug}" is not installed here; the console opens in the default look until it is.`;
  }

  /** A site keeps its choice among its settings; only a workspace's is named in the manifest. */
  private static async chosenBySite(reader: TenantArchiveReader): Promise<string> {
    const { META } = SystemConstants.TABLE;
    if (!reader.manifest.tables.some((table) => table.name === META)) return '';
    for await (const row of reader.rows(META)) {
      if (row.key === SystemConstants.META_KEY.ADMIN_APPEARANCE) return String(row.value ?? '').trim();
    }
    return '';
  }
}
