import { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { FileDownload } from '@/lib/file-download';
import { Card } from '@/components/ui/view/card.client';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { SiteRecord } from '@/lib/tenants/site-record';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * A site's export archives, each with a button that downloads it.
 *
 * This card used to print one filename and send the operator to Settings → Backups to find it — a
 * "go elsewhere" that made a working feature look broken. The archives were always real; only the
 * card was inert.
 */
export class SiteExportsCard extends AdminComponent {

  @prop declare site: SiteRecord;

  private async download(id: string): Promise<void> {
    try {
      await FileDownload.save(AdminConstants.ENDPOINTS.SYSTEM.BACKUP_DOWNLOAD(id));
    } catch (error: unknown) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('sites.download'), error instanceof Error ? error.message : String(error));
    }
  }

  /** A size an operator reads, rather than a byte count. */
  private static megabytes(bytes: number): string {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  render(): ReactNode {
    const exports = this.site.exports;
    return (
      <Card title={exports.length ? AdminI18n.t('sites.exportsCount', { count: exports.length }) : AdminI18n.t('sites.exports')}>
        <p className="fc-sites__text">
          {AdminI18n.t('sites.aPortableArchiveOfThis')}
        </p>
        {exports.length === 0 ? (
          <p className="fc-sites__none">{AdminI18n.t('sites.neverExported')}</p>
        ) : (
          /* A row per archive, with the download as a real button rather than the filename being the
             only clickable thing. It was one naked line of monospace text under a paragraph. */
          <div className={`overflow-hidden divide-y mt-3 fc-tone-divide`}>
            {exports.map((entry) => (
              <div key={entry.id} className={`group flex items-center gap-3 px-3 py-2.5 transition-colors fc-tone-hover`}>
                <div className={`h-9 w-9 shrink-0 rounded-lg flex items-center justify-center fc-tone-brand-soft fc-tone-brand`}>
                  <FrameworkIcons.Package size={18} strokeWidth={1.5} />
                </div>
                <div className="flex-1 min-w-0">
                  <span className={`text-sm font-medium tracking-tight truncate fc-tone-text`}>
                    {new Date(entry.modifiedAt).toLocaleString(AdminI18n.locale)}
                  </span>
                  <p className={`text-xs leading-snug truncate font-mono fc-tone-muted`}>{entry.filename}</p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className={`fc-size-xs tabular-nums fc-tone-muted`}>
                    {SiteExportsCard.megabytes(entry.sizeBytes)}
                  </span>
                  <Button size={FieldSize.SM} variant={ButtonVariant.OUTLINE} icon={<FrameworkIcons.Download size={13} />} onClick={() => { void this.download(entry.id); }}>{AdminI18n.t('sites.download')}</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    );
  }
}
