import { ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { NotificationProvider } from '@/components/view/notification-context.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { ProgressBar } from '@/components/ui/view/progress-bar.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkResumer } from '@/lib/platform-work/platform-work-resumer';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';
import { IPlatformWork } from '@/lib/platform-work/interfaces/platform-work.interface';
import { IPlatformWorkNotice } from '@/lib/platform-work/interfaces/platform-work-notice.interface';

/**
 * What the platform is doing right now, in the corner where the toasts stand, on every page of the
 * console and in every appearance: an update of the plugins or of the platform, its step and how far it
 * is, then how it ended. A card can be put away while the work goes on. An ending stays until it is closed, because the person may be elsewhere by then.
 */
export class PlatformWorkCards extends AdminComponent {
  @state private works: IPlatformWork[] = [];
  @state private notices: IPlatformWorkNotice[] = [];
  @state private root: HTMLElement | null = null;

  /** How often an open console asks whether an update started by itself. */
  private static readonly DETECT_MS = 10_000;

  private unsubscribe: (() => void) | null = null;
  private resumed = false;

  componentDidMount(): void {
    this.root = document.getElementById(NotificationProvider.ROOT_ID);
    this.unsubscribe = PlatformWorkTracker.subscribe((finished) => {
      this.read();
      if (finished) this.runtime.plugins?.triggerRefresh?.();
    });
    this.read();
    this.resume();
    const timer = window.setInterval(this.detect, PlatformWorkCards.DETECT_MS);
    document.addEventListener('visibilitychange', this.detect);
    this.onUnmount(() => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', this.detect);
    });
  }

  componentDidUpdate(): void {
    this.resume();
  }

  componentWillUnmount(): void {
    this.unsubscribe?.();
  }

  private read(): void {
    this.works = PlatformWorkTracker.running().filter((work) => !work.closed);
    this.notices = PlatformWorkTracker.ended();
  }

  /** Once it is known who is signed in: only the platform's administrator may ask about its work. */
  private resume(): void {
    if (this.resumed || !PlatformAccess.canManagePlatform(this.auth.user)) return;
    this.resumed = true;
    PlatformWorkResumer.resume();
  }

  /** A console nobody looks at does not ask; it does as soon as it is looked at again. */
  @bound private detect(): void {
    if (this.resumed && document.visibilityState !== 'hidden') void PlatformWorkResumer.detect();
  }

  private static title(work: IPlatformWork): string {
    if (work.kind === PlatformWorkKind.PLATFORM) return AdminI18n.t('settings.updates.systemUpdates');
    return AdminI18n.t(work.kind === PlatformWorkKind.UPDATE_ALL ? 'plugins.list.updatingPlugins' : 'plugins.list.updatingPlugin');
  }

  private static mark(notice: IPlatformWorkNotice): ReactNode {
    if (notice.type === NotificationType.SUCCESS) return <FrameworkIcons.Check size={16} />;
    if (notice.type === NotificationType.ERROR) return <FrameworkIcons.Alert size={16} />;
    return <FrameworkIcons.Info size={16} />;
  }

  private renderWork(work: IPlatformWork): ReactNode {
    return (
      <div key={work.id} className="fc-toast fc-toast--work" role="status">
        <div className="fc-toast__text">
          <span className="fc-toast__title">{PlatformWorkCards.title(work)}</span>
          {work.message ? <span className="fc-toast__message">{work.message}</span> : null}
          <ProgressBar value={work.percent} />
        </div>
        <button type="button" className="fc-toast__close" aria-label={AdminI18n.t('common.close')} onClick={() => PlatformWorkTracker.close(work.id)}>
          <FrameworkIcons.Close size={15} />
        </button>
      </div>
    );
  }

  private renderNotice(notice: IPlatformWorkNotice, index: number): ReactNode {
    return (
      <div key={`${index}:${notice.title}`} className="fc-toast fc-toast--work" data-type={notice.type.value} role="status">
        <span className="fc-toast__mark">{PlatformWorkCards.mark(notice)}</span>
        <div className="fc-toast__text">
          <span className="fc-toast__title">{notice.title}</span>
          <span className="fc-toast__message">{notice.message}</span>
          {notice.reload ? <Button variant={ButtonVariant.SECONDARY} className="fc-toast__action" onClick={() => window.location.reload()}>{AdminI18n.t('common.reload')}</Button> : null}
        </div>
        <button type="button" className="fc-toast__close" aria-label={AdminI18n.t('common.close')} onClick={() => PlatformWorkTracker.dismiss(notice)}>
          <FrameworkIcons.Close size={15} />
        </button>
      </div>
    );
  }

  render(): ReactNode {
    if (!this.root || (!this.works.length && !this.notices.length)) return null;
    return this.portal(
      <>
        {this.notices.map((notice, index) => this.renderNotice(notice, index))}
        {this.works.map((work) => this.renderWork(work))}
      </>,
      this.root,
    );
  }
}
