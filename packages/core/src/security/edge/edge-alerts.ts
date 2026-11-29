import { Logger } from '@core/logging';
import { NotificationsContextProxy } from '@core/plugin/context/notifications';
import { PluginEmailTemplateFileService } from '@core/plugin/services/plugin-email-template-file-service';
import { FrameworkAdminAlerts } from '@core/email/framework-admin-alerts';
import { EmailTemplateRegistry } from '@core/email/email-template-registry';
import type { EdgeStopStore } from '@core/security/edge/edge-stop-store';

/**
 * Tells the platform's administrators what the gateway did on its own (the "Edge security" alert, which
 * each of them can switch off in their profile): it stopped scanners, or its watchdog restarted it.
 *
 * A stop needs nothing from anyone and scanners come in waves of hundreds of addresses, so stops are told
 * at most once every {@link WINDOW_MS} (a day), in one message naming every stop not told yet. Which stops
 * were told, and when the last message went, is kept on the stops themselves (`alerted_at`), so a restart
 * neither repeats a message nor loses one. The list in Settings → Security → Stopped addresses is always
 * complete; the message only says to look. A watchdog restart means the sites were down: always sent.
 */
export class EdgeAlerts {
  static readonly WINDOW_MS = 24 * 60 * 60_000;
  /** How often a due message is looked for when no new stop arrives. */
  static readonly CHECK_MS = 60 * 60_000;
  private static readonly SCANNER_TEMPLATE = 'edge-scanner-stopped';
  private static readonly RESTART_TEMPLATE = 'gateway-restarted';
  private static readonly AUTHORITY_TEMPLATE = 'edge-authority-expiring';
  /** Stops named in one message; the rest are counted. */
  private static readonly LISTED = 20;

  private readonly logger = new Logger({ namespace: 'edge-alerts' });
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly manager: any,
    private readonly stops: Pick<EdgeStopStore, 'list' | 'markAlerted'>,
    private readonly now: () => number = Date.now,
    private readonly send: (message: { subject: string; text: string; html: string }, template: string) => Promise<unknown> = (message, template) =>
      NotificationsContextProxy.createNotificationsProxy(this.manager, 'system').notifyAdmins(message, { category: FrameworkAdminAlerts.EDGE_SECURITY, template }),
  ) {}

  /** Lists the three alerts in the email catalog, each drawn with example data. */
  static registerCatalog(): void {
    const sample = { address: '203.0.113.30', until: '2026-11-24 09:00 UTC', hosts: 'shop.example.com', paths: '/.env, /wp-login.php' };
    const entries: Array<[string, string, Record<string, unknown>]> = [
      [EdgeAlerts.SCANNER_TEMPLATE, 'edgeScannerStopped', { isSingle: false, address: sample.address, count: 2, windowHours: Math.round(EdgeAlerts.WINDOW_MS / 3_600_000), stops: [sample, { ...sample, address: '203.0.113.31' }] }],
      [EdgeAlerts.RESTART_TEMPLATE, 'gatewayRestarted', { reason: 'pool to the frontend stalled', at: '2026-11-24 01:24:00 UTC' }],
      [EdgeAlerts.AUTHORITY_TEMPLATE, 'edgeAuthorityExpiring', { notAfter: '2026-12-24', daysLeft: 14 }],
    ];
    for (const [key, words, data] of entries) {
      EmailTemplateRegistry.register('', {
        key,
        labelKey: `emails.catalog.platform.${words}.label`,
        triggerKey: `emails.catalog.platform.${words}.trigger`,
        category: FrameworkAdminAlerts.EDGE_SECURITY,
        sensitive: false,
        sample: data,
        method: '',
      }, async () => PluginEmailTemplateFileService.renderEmail(key, data));
    }
  }

  /** Looks for a due message every {@link CHECK_MS}, so stops from a quiet day are still told. */
  start(): void {
    this.timer ??= setInterval(() => { void this.scannerStopped(); }, EdgeAlerts.CHECK_MS);
    this.timer.unref?.();
  }

  /** A new stop, or the periodic look: sends the message when one is due. */
  async scannerStopped(): Promise<void> {
    this.running ??= this.flush().finally(() => { this.running = null; });
    return this.running;
  }

  async gatewayRestarted(reason: string, at: string): Promise<void> {
    await this.deliver(EdgeAlerts.RESTART_TEMPLATE, { reason: reason || 'not given', at });
  }

  /** The root every edge is checked against runs out soon (30 and 14 days ahead). */
  async authorityExpiring(notAfter: Date, daysLeft: number): Promise<void> {
    await this.deliver(EdgeAlerts.AUTHORITY_TEMPLATE, { notAfter: notAfter.toISOString().slice(0, 10), daysLeft });
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Sends the stops not told yet, unless the last message went less than a window ago. */
  private async flush(): Promise<void> {
    try {
      const all = await this.stops.list();
      const untold = all.filter((stop) => !stop.alertedAt);
      if (!untold.length) return;
      const last = Math.max(0, ...all.map((stop) => Date.parse(stop.alertedAt) || 0));
      if (last && this.now() - last < EdgeAlerts.WINDOW_MS) return;
      await this.stops.markAlerted(untold.map((stop) => stop.id), new Date(this.now()));
      await this.deliver(EdgeAlerts.SCANNER_TEMPLATE, {
        isSingle: untold.length === 1,
        address: untold[0].address,
        count: untold.length,
        windowHours: Math.round(EdgeAlerts.WINDOW_MS / 3_600_000),
        stops: untold.slice(0, EdgeAlerts.LISTED).map((stop) => ({
          address: stop.address,
          until: stop.until.replace('T', ' ').slice(0, 16) + ' UTC',
          hosts: stop.hosts.join(', '),
          paths: stop.paths.join(', '),
        })),
      });
    } catch (error: any) {
      this.logger.warn(`Could not prepare the scanner message: ${error?.message || error}`);
    }
  }

  /** Rendered and sent; any failure is logged, never thrown — the stop or restart is already recorded. */
  private async deliver(template: string, data: Record<string, unknown>): Promise<void> {
    try {
      await this.send(PluginEmailTemplateFileService.renderEmail(template, data), template);
    } catch (error: any) {
      this.logger.warn(`Could not send the edge alert "${template}": ${error?.message || error}`);
    }
  }
}
