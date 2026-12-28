import { ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { UnsavedWork } from '@/lib/unsaved-work/unsaved-work';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Asks before the page is left with something unsaved on it, in the words the drawers ask with. */
export class UnsavedWorkPrompt extends AdminComponent {
  @state private asked: (() => void) | null = null;

  /** The operator agreed: the way out they chose is let through. */
  private leaving = false;
  /** The open page's own place in the browser's history, to return to when Back is pressed. */
  private here: { state: unknown; href: string } | null = null;

  componentDidMount(): void {
    UnsavedWork.shared.attach((leave) => { if (this.leaving) leave(); else this.ask(leave); });
    this.onUnmount(() => UnsavedWork.shared.attach(null));
    this.listen(window, 'beforeunload', this.onUnload);
    this.listen(window, 'click', this.onClick, { capture: true });
    this.listen(window, UnsavedWork.BACK_EVENT, this.onBack);
    for (const event of ['pointerdown', 'keydown']) this.listen(window, event, this.remember, { capture: true });
  }

  private get mustAsk(): boolean {
    return !this.leaving && UnsavedWork.shared.isHeld;
  }

  private ask(leave: () => void): void {
    this.setState({ asked: leave });
  }

  @bound private remember(): void {
    this.leaving = false;
    this.here = { state: window.history.state, href: window.location.href };
  }

  @bound private onUnload(event: Event): void {
    if (this.mustAsk) event.preventDefault();
  }

  /** `next/link` does not go through the router, so a link is stopped before it hears the click. */
  @bound private onClick(event: Event): void {
    const click = event as MouseEvent;
    const link = (click.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!link || click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
    if ((link.target && link.target !== '_self') || link.hasAttribute('download') || !link.protocol.startsWith('http')) return;
    if (!UnsavedWork.isAnotherPage(link.href) || !this.mustAsk) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.ask(() => { if (link.isConnected) link.click(); else window.location.assign(link.href); });
  }

  /** The browser has already moved: put the page's own address back, and go only on a yes. */
  @bound private onBack(event: Event): void {
    if (!this.here || !UnsavedWork.isAnotherPage(this.here.href) || !this.mustAsk) return;
    event.preventDefault();
    window.history.pushState(this.here.state, '', this.here.href);
    this.ask(() => window.history.back());
  }

  @bound private agree(): void {
    const leave = this.asked;
    this.asked = null;
    this.leaving = true;
    leave?.();
  }

  @bound private stay(): void { this.asked = null; }

  render(): ReactNode {
    return (
      <ConfirmDialog
        isOpen={Boolean(this.asked)}
        onClose={this.stay}
        onConfirm={this.agree}
        title={AdminI18n.t('collection.edit.unsavedChanges')}
        description={AdminI18n.t('collection.edit.panel.leaveUnsaved')}
        confirmLabel={AdminI18n.t('collection.edit.discard')}
      />
    );
  }
}
