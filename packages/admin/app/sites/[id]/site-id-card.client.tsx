import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Card } from '@/components/ui/view/card.client';
import { PromptDialog } from '@/components/ui/view/prompt-dialog.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { SiteRecord } from '@/lib/tenants/site-record';
import { SitesClient } from '@/lib/tenants/sites-client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminRichText } from '@/components/ui/view/admin-rich-text.client';

/**
 * Change the site's id. Two steps, like a deletion: the new id, then the slug typed as confirmation.
 * An export is written first; the page then moves to the site's new address.
 */
export class SiteIdCard extends AdminComponent {
  @prop declare site: SiteRecord;
  @prop declare onIdChanged: (id: string) => void;

  @state asking = false;
  @state confirming = false;
  @state busy = false;
  @state newId = '';

  @bound ask(): void {
    this.asking = true;
  }

  @bound close(): void {
    this.asking = false;
    this.confirming = false;
  }

  @bound chooseId(typed: string): void {
    const id = typed.trim();
    if (!id || id === this.site.id) return;
    this.newId = id;
    this.asking = false;
    this.confirming = true;
  }

  @bound
  async confirm(typed: string): Promise<void> {
    if (typed.trim() !== this.site.slug) {
      this.runtime.notify.addNotification({ title: AdminI18n.t('sites.idNotChanged'), message: AdminI18n.t('sites.typeExactlyToConfirm', { slug: this.site.slug }), type: NotificationType.ERROR });
      return;
    }
    this.busy = true;
    try {
      const result = await SitesClient.changeId(this.site.id, this.newId, typed.trim());
      this.confirming = false;
      this.runtime.notify.addNotification({
        title: AdminI18n.t('sites.idChanged'),
        message: AdminI18n.t('sites.idChangedMessage', { from: this.site.id, to: result.id, archive: result.archive }),
        type: NotificationType.INFO,
      });
      this.onIdChanged(result.id);
    } catch (err: any) {
      this.runtime.notify.addNotification({ title: AdminI18n.t('sites.idNotChanged'), message: err?.message || '', type: NotificationType.ERROR });
    } finally {
      this.busy = false;
    }
  }

  render(): ReactNode {
    return (
      <Card title={AdminI18n.t('sites.siteId')} icon={<FrameworkIcons.Key size={16} />}>
        <p className="fc-sites__text">
          <AdminRichText k="sites.siteIdExplained" vars={{ id: this.site.id }} />
        </p>
        <div className="fc-sites__actions">
          <Button variant={ButtonVariant.SECONDARY} onClick={this.ask} icon={<FrameworkIcons.Edit size={14} />}>{AdminI18n.t('sites.changeId')}</Button>
        </div>
        <PromptDialog
          isOpen={this.asking}
          onClose={this.close}
          onConfirm={this.chooseId}
          title={AdminI18n.t('sites.newIdFor', { slug: this.site.slug })}
          description={AdminI18n.t('sites.newIdRules')}
          placeholder={this.site.id}
          confirmLabel={AdminI18n.t('sites.next')}
          icon={<FrameworkIcons.Edit size={16} />}
        />
        <PromptDialog
          isOpen={this.confirming}
          onClose={this.close}
          onConfirm={this.confirm}
          title={AdminI18n.t('sites.changeIdFromTo', { from: this.site.id, to: this.newId })}
          description={AdminI18n.t('sites.typeTheSlugToConfirm', { slug: this.site.slug })}
          placeholder={this.site.slug}
          confirmLabel={AdminI18n.t('sites.exportAndChangeId')}
          isLoading={this.busy}
          icon={<FrameworkIcons.Key size={16} />}
        />
      </Card>
    );
  }
}
