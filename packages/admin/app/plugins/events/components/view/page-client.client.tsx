import { NotificationType } from '@/components/enums/notification-type.enum';
import { ReactNode } from 'react';
import { FrameworkIcons } from '@fromcode119/react';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Badge } from '@/components/ui/view/badge.client';
import { Button } from '@/components/ui/view/button.client';
import { EmptyState } from '@/components/ui/view/empty-state.client';
import { ListRow } from '@/components/ui/view/list-row.client';
import { ListShell } from '@/components/ui/view/list-shell.client';
import { Loader } from '@/components/ui/view/loader.client';
import { RecordCard } from '@/components/ui/view/record-card.client';
import { StatePage } from '@/components/ui/view/state-page.client';
import { state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { PlatformOnlyPanel } from '@/components/view/platform-only-panel.client';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { EventDeliveriesPageController } from '@/app/plugins/events/event-deliveries-page-controller';
import { IEventDeliveryFailure } from '@/app/plugins/events/interfaces/event-delivery-failure.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The console's view of events a plugin listener failed to handle: the open failures, each retryable.
 * Platform scope only — the ledger spans every site, which is the operator's view.
 */
export class EventDeliveriesPageClient extends AdminComponent {
  private mounted = false;

  @state loading = true;
  /** Null when the list could not be read, which is not the same as nothing having failed. */
  @state failures: IEventDeliveryFailure[] | null = [];
  @state retryingId: string | number | null = null;

  private get canManagePlatform(): boolean {
    return PlatformAccess.canManagePlatform(this.auth.user);
  }

  componentDidMount(): void {
    this.mounted = true;
    if (!this.canManagePlatform) {
      this.loading = false;
      return;
    }
    void this.fetch();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private async fetch(): Promise<void> {
    this.loading = true;
    try {
      const failures = await EventDeliveriesPageController.fetchFailures();
      if (this.mounted) this.failures = failures;
    } catch (error) {
      if (this.mounted) this.failures = null;
      console.error('[EventDeliveriesPage] Failed to fetch failures:', error);
    } finally {
      if (this.mounted) this.loading = false;
    }
  }

  private async retry(id: string | number): Promise<void> {
    const { notify } = this.runtime.notify;
    this.retryingId = id;
    try {
      await EventDeliveriesPageController.retry(id);
      notify(NotificationType.SUCCESS, AdminI18n.t('plugins.events.retried'), AdminI18n.t('plugins.events.retriedDetail'));
      await this.fetch();
    } catch (error) {
      notify(NotificationType.ERROR, AdminI18n.t('plugins.events.retryFailed'), (error as { message?: string })?.message || '');
    } finally {
      if (this.mounted) this.retryingId = null;
    }
  }

  render(): ReactNode {
    if (!this.canManagePlatform) {
      return <PlatformOnlyPanel detail={AdminI18n.t('plugins.events.platformOnly')} />;
    }
    if (this.loading) return <Loader label={AdminI18n.t('plugins.events.loading')} />;
    const failures = this.failures;
    if (!failures) {
      return <StatePage icon={<FrameworkIcons.Activity size={18} />} title={AdminI18n.t('plugins.events.unavailable')} hint={AdminI18n.t('plugins.events.unavailableHint')} />;
    }
    if (!failures.length) {
      return (
        <RecordCard>
          <EmptyState icon={<FrameworkIcons.CheckCircle size={18} />} title={AdminI18n.t('plugins.events.none')} hint={AdminI18n.t('plugins.events.noneHint')} />
        </RecordCard>
      );
    }
    return (
      <ListShell title={AdminI18n.t('plugins.events.failed')} count={failures.length}>
        <div>
          {failures.map((failure) => (
            <ListRow key={String(failure.id)} icon={<FrameworkIcons.Alert size={16} />} title={failure.event} failed
              badges={<Badge variant={BadgeVariant.DEFAULT}>{failure.pluginSlug}</Badge>}
              description={failure.error}
              descriptionTitle={failure.error || undefined}
              meta={`${AdminI18n.t('plugins.events.attempts')}: ${failure.attempts}`}
              actions={(
                <Button variant={ButtonVariant.SECONDARY} disabled={this.retryingId !== null} isLoading={this.retryingId === failure.id} icon={<FrameworkIcons.Refresh size={15} />} onClick={() => void this.retry(failure.id)}>
                  {AdminI18n.t('plugins.events.retry')}
                </Button>
              )} />
          ))}
        </div>
      </ListShell>
    );
  }
}
