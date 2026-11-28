import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { EmailCatalogText } from '@/app/emails/email-catalog-text';

/**
 * The names the email screens show for what the log stores as keys: a template's catalog name, the
 * sending extension's name, a stream's label. A key nothing names any more is shown as stored.
 */
export class EmailNames {
  static readonly EMPTY = new EmailNames(new Map(), {}, {});

  private constructor(
    private readonly templates: Map<string, string>,
    private readonly senders: Record<string, string>,
    private readonly categories: Record<string, { label?: string; labelKey?: string }>,
  ) {}

  /** From a catalog response: its entries and the `names` the api sent with them. */
  static from(response: any): EmailNames {
    const rows: any[] = Array.isArray(response?.templates) ? response.templates : [];
    return new EmailNames(
      new Map(rows.map((row) => [String(row.id), EmailCatalogText.label(row)])),
      response?.names?.senders ?? {},
      response?.names?.categories ?? {},
    );
  }

  static async load(): Promise<EmailNames> {
    try {
      return EmailNames.from(await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.EMAILS.CATALOG));
    } catch {
      return EmailNames.EMPTY;
    }
  }

  template(id: unknown): string {
    return this.templates.get(String(id)) || String(id);
  }

  /** An extension's name; the platform itself when no sender is recorded. */
  sender(slug: unknown): string {
    const key = String(slug ?? '').trim();
    return key ? (this.senders[key] || key) : AdminI18n.t('emails.platform');
  }

  /** A stream's label; transactional when the email belongs to none. */
  category(key: unknown): string {
    const value = String(key ?? '').trim();
    if (!value) return AdminI18n.t('emails.transactional');
    const stream = this.categories[value];
    return stream?.label || AdminI18n.optional(String(stream?.labelKey || '')) || value;
  }
}
