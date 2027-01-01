import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { StatusCard } from '@/components/ui/view/status-card.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { PendingReleaseList } from '@/app/settings/updates/pending-release-list.client';
import { PlatformUpdateView } from '@/app/settings/updates/platform-update-view';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PlatformUpdateFollower } from '@/lib/platform-work/platform-update-follower';
import { StatusTone } from '@/components/ui/enums/status-tone.enum';

/**
 * The head of System updates: whether the platform is up to date, what the newer version changes, or how
 * far its installation is. What it says is decided in {@link PlatformUpdateView}.
 */
export class PlatformUpdateCard extends AdminComponent {
  @prop declare update: PlatformUpdateView;
  @prop declare releases: Array<{ version: string; notes: string }>;
  @prop declare installing: boolean;
  @prop declare onInstall: () => void;
  @prop declare onChanged: () => void;
  /** A fresh update check taken while following an update, handed to the page without a spinner. */
  @prop declare onPolled: (check: any) => void;

  @state confirmRestart = false;
  @state restarting = false;

  private static readonly POLL_MS = 5000;
  private poll: ReturnType<typeof setTimeout> | null = null;

  componentDidMount(): void {
    this.follow();
  }

  componentDidUpdate(): void {
    this.follow();
  }

  componentWillUnmount(): void {
    if (this.poll) clearTimeout(this.poll);
  }

  /**
   * Quiet on purpose: in the middle of an update the api restarts, and a refused check then is
   * expected, not an error to pop up. When the update ends the page reloads, because the admin it is
   * running in may itself have been replaced.
   */
  private follow(): void {
    if (this.poll || !this.update.running) return;
    this.poll = setTimeout(async () => {
      this.poll = null;
      const check = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.UPDATE_CHECK, { noDedupe: true }).catch(() => null);
      if (!check?.selfUpdate) return this.follow();
      if (!check.selfUpdate.requested && check.selfUpdate.status?.state !== 'updating') {
        window.location.reload();
        return;
      }
      this.onPolled(check);
    }, PlatformUpdateCard.POLL_MS);
  }

  @bound private openRestart(): void { this.confirmRestart = true; }
  @bound private closeRestart(): void { this.confirmRestart = false; }

  /** "Update with restart": the operator accepts the short interruption rolling would have avoided. */
  @bound
  private async updateWithRestart(): Promise<void> {
    this.restarting = true;
    try {
      await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.UPDATE_APPLY, { restart: true });
      PlatformUpdateFollower.begin();
      this.confirmRestart = false;
      this.onChanged();
    } catch (error: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.updates.updateFailed'), error?.message || '');
    } finally {
      this.restarting = false;
    }
  }

  private get icon(): ReactNode {
    const view = this.update;
    if (view.tone === StatusTone.SUCCESS) return <FrameworkIcons.Check size={20} />;
    if (view.tone !== StatusTone.INFO) return <FrameworkIcons.Alert size={20} />;
    return view.running ? <FrameworkIcons.Loader size={20} className="animate-spin motion-reduce:animate-none" /> : <FrameworkIcons.ArrowUp size={20} />;
  }

  private get action(): ReactNode {
    if (this.update.heldRolling) {
      return <Button variant={ButtonVariant.PRIMARY} isLoading={this.restarting} onClick={this.openRestart}>{this.restartLabel}</Button>;
    }
    if (!this.update.canInstall) return null;
    return <Button variant={ButtonVariant.PRIMARY} isLoading={this.installing} onClick={this.onInstall}>{AdminI18n.t('plugins.versions.install')}</Button>;
  }

  private get restartLabel(): string {
    return AdminI18n.t('settings.updates.selfUpdate.updateWithRestart', { version: this.update.heldBy });
  }

  render(): ReactNode {
    const { update: view, releases } = this;
    const notes = view.hasUpdate && !view.running && releases.length > 0;
    return (
      <>
        <StatusCard tone={view.tone} icon={this.icon} title={view.title} action={this.action} steps={view.steps} stepsLabel={view.title}
          body={notes ? <PendingReleaseList releases={releases} /> : undefined}>
          {view.text}
        </StatusCard>
        <ConfirmDialog
          isOpen={this.confirmRestart}
          onClose={this.closeRestart}
          onConfirm={this.updateWithRestart}
          isLoading={this.restarting}
          title={this.restartLabel}
          description={AdminI18n.t('settings.updates.selfUpdate.updateWithRestartExplained')}
        />
      </>
    );
  }
}
