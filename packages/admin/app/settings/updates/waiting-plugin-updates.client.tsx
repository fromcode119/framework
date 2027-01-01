import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminLink } from '@/components/view/admin-link.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { ListCard } from '@/components/ui/view/list-card.client';
import { ListRow } from '@/components/ui/view/list-row.client';
import { PluginConsentHost } from '@/components/plugins/view/plugin-consent-host.client';
import { PluginConsentCopy } from '@/components/plugins/plugin-consent-copy';
import { PluginConsentRequest } from '@/components/plugins/plugin-consent-request';
import { IPluginConsentSummary } from '@/components/plugins/interfaces/plugin-consent-summary.interface';
import { IPluginUpdateReport } from '@/app/settings/updates/interfaces/plugin-update-report.interface';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The plugin updates that need a person: a version that asks for something new, which installs once it is
 * approved here, and one that could not be installed. Draws nothing while nothing waits.
 *
 * The report is as old as the last hourly check, so what still waits for approval is asked now: one
 * approved since then is not shown again.
 */
export class WaitingPluginUpdates extends AdminComponent {
  @prop declare report: IPluginUpdateReport | null;

  @state private waiting: IPluginConsentSummary[] = [];
  @state private failed: { slug: string; error: string }[] = [];
  @state private reviewing: string[] = [];

  componentDidMount(): void {
    void this.load();
  }

  componentDidUpdate(previous: { report: IPluginUpdateReport | null }): void {
    if (previous.report !== this.report) void this.load();
  }

  private async load(): Promise<void> {
    const entries = this.report?.failed ?? [];
    const pending = await Promise.all(entries.map((entry) => PluginConsentRequest.pending(entry.slug)));
    this.waiting = pending.filter((summary): summary is IPluginConsentSummary => summary !== null);
    this.failed = entries.filter((entry, index) => !pending[index] && !entry.needsApproval);
  }

  @bound private finished(): void {
    this.reviewing = [];
    void this.load();
  }

  @bound private approved(): void {
    this.runtime.plugins?.triggerRefresh?.();
  }

  private nameOf(slug: string): string {
    return (this.runtime.plugins?.plugins ?? []).find((plugin: { slug: string; name: string }) => plugin.slug === slug)?.name ?? slug;
  }

  private static asks(summary: IPluginConsentSummary): string {
    const entries = summary.entries.filter((entry) => entry.isNew).map((entry) => PluginConsentCopy.of(entry, summary.anyHostReason).title);
    return AdminI18n.t('settings.updates.waiting.asks', { version: summary.version, entries: entries.join('; ') });
  }

  render(): ReactNode {
    if (!this.waiting.length && !this.failed.length) return null;
    const review = AdminI18n.t('plugins.list.reviewWaitingUpdates');
    return (
      <section className="fc-status-rows">
        <h2 className="fc-ext-section fc-ext-section--first">{AdminI18n.t('settings.updates.waiting.title')}</h2>
        <ListCard>
          {this.waiting.map((summary) => (
            <ListRow key={summary.slug} icon={<FrameworkIcons.Puzzle size={16} />} title={summary.name || summary.slug} description={WaitingPluginUpdates.asks(summary)}
              actions={<Button variant={ButtonVariant.SECONDARY} onClick={() => { this.reviewing = [summary.slug]; }}>{review}</Button>} />
          ))}
          {this.failed.map((entry) => (
            <ListRow key={entry.slug} icon={<FrameworkIcons.Puzzle size={16} />} title={this.nameOf(entry.slug)} failed description={`${AdminI18n.t('settings.updates.updateFailed')}: ${entry.error}`}
              actions={<Button variant={ButtonVariant.SECONDARY} as={AdminLink} href={AdminConstants.ROUTES.PLUGINS.DETAIL(entry.slug)}>{review}</Button>} />
          ))}
        </ListCard>
        <PluginConsentHost slugs={this.reviewing} onApproved={this.approved} onFinished={this.finished} />
      </section>
    );
  }
}
