import { EmailTemplateRegistry } from '@core/email/email-template-registry';
import { FrameworkAdminAlerts } from '@core/email/framework-admin-alerts';
import { FrameworkEmailLayout } from '@core/email/framework-email-layout';
import { PlatformAlertLanguage } from '@core/email/platform-alert-language';
import { PluginEmailTemplateFileService } from '@core/plugin/services/plugin-email-template-file-service';

/**
 * The platform's own alerts to its operators, declared to the email catalog: plugins that stopped or
 * wait for approval, monitoring incidents, certificates running out, the gateway, telemetry.
 *
 * Each preview is drawn exactly as the alert is sent: its template file, inside the operator frame
 * ({@link FrameworkEmailLayout}) with the platform's name and email logo. They go to the platform's
 * administrators, not to a site's, so a site's console does not list them.
 */
export class FrameworkAlertCatalog {
  private static readonly AT = '2026-11-24 08:00 UTC';

  /** [template file, i18n word, stream, example data] */
  private static readonly ENTRIES: ReadonlyArray<readonly [string, string, string | undefined, Record<string, unknown>]> = [
    ['plugin-health-notification', 'pluginHealth', FrameworkAdminAlerts.PLUGIN_HEALTH, { count: 1, plugins: [{ slug: 'shop', held: true, reason: 'awaiting approval' }] }],
    ['plugin-approval-waiting', 'pluginApprovalWaiting', FrameworkAdminAlerts.PLUGIN_APPROVAL, { slug: 'shop', missing: 'network, files' }],
    ['plugin-capabilities-auto-approved', 'pluginAutoApproved', FrameworkAdminAlerts.PLUGIN_APPROVAL, { slug: 'shop', missing: 'network' }],
    ['plugin-core-too-old', 'pluginCoreTooOld', FrameworkAdminAlerts.PLUGIN_APPROVAL, { slug: 'shop', message: '"shop" needs platform 0.3.0 or newer; this installation runs 0.2.661.' }],
    ['plugin-needs-key', 'pluginNeedsKey', FrameworkAdminAlerts.PLUGIN_APPROVAL, { slug: 'shop', message: '"shop" needs a key and none was found. Put the key file you were given in data/licences, then enable it.' }],
    ['plugin-rolled-back', 'pluginRolledBack', FrameworkAdminAlerts.PLUGIN_APPROVAL, { slug: 'shop', failedVersion: '0.1.12', previousVersion: '0.1.11', reason: 'Security Violation: Missing "email" capability.' }],
    ['plugin-update-waiting', 'pluginUpdateWaiting', FrameworkAdminAlerts.PLUGIN_APPROVAL, { slug: 'shop', version: '0.1.12', running: '0.1.11', missing: 'email' }],
    ['plugin-network-narrowed', 'pluginNetworkNarrowed', FrameworkAdminAlerts.PLUGIN_APPROVAL, { slug: 'shop', hosts: 'api.example.com, maps.example.com' }],
    ['monitoring-incident', 'monitoringIncident', FrameworkAdminAlerts.MONITORING, { isPluginUnhealthy: true, subject: 'shop', reason: 'held', openedAt: FrameworkAlertCatalog.AT }],
    ['certificate-expiry', 'certificateExpiry', FrameworkAdminAlerts.CERTIFICATE_EXPIRY, { host: 'shop.example.com', siteSlug: 'shop', issuer: 'Example CA', notAfter: '2026-12-08', daysRemaining: 14 }],
    ['edge-scanner-stopped', 'edgeScannerStopped', FrameworkAdminAlerts.EDGE_SECURITY, {
      isSingle: false, address: '203.0.113.30', count: 2, windowHours: 24,
      stops: [
        { address: '203.0.113.30', until: '2026-11-24 09:00 UTC', hosts: 'shop.example.com', paths: '/.env, /wp-login.php' },
        { address: '203.0.113.31', until: '2026-11-24 09:00 UTC', hosts: 'shop.example.com', paths: '/.git/config' },
      ],
    }],
    ['gateway-restarted', 'gatewayRestarted', FrameworkAdminAlerts.EDGE_SECURITY, { reason: 'pool to the frontend stalled', at: FrameworkAlertCatalog.AT }],
    ['edge-authority-expiring', 'edgeAuthorityExpiring', FrameworkAdminAlerts.EDGE_SECURITY, { notAfter: '2026-12-24', daysLeft: 14 }],
    ['plugin-telemetry-critical', 'telemetryCritical', undefined, {
      appName: 'Fromcode', pluginLabel: 'shop', level: 'ERROR', timestamp: FrameworkAlertCatalog.AT,
      headline: 'Payment provider did not answer', shortHeadline: 'Payment provider did not answer', contextText: '(none)',
    }],
    ['plugin-telemetry-digest', 'telemetryDigest', undefined, {
      appName: 'Fromcode', fromIso: '2026-11-17', toIso: '2026-11-24', totalEntries: 1204, scanError: '',
      levels: { error: 3, warn: 41, info: 1160, debug: 0 }, topPlugins: [{ slug: 'shop', count: 640 }], criticalEntries: [],
    }],
    ['plugin-telemetry-test', 'telemetryTest', undefined, { appName: 'Fromcode', nowIso: FrameworkAlertCatalog.AT, actorId: '1', actorEmail: 'maria@example.com', actorRoles: 'admin' }],
  ];

  /** `manager` reads the platform name and email logo the frame shows. */
  static register(manager: Parameters<typeof FrameworkEmailLayout.wrap>[0]): void {
    for (const [key, words, category, sample] of FrameworkAlertCatalog.ENTRIES) {
      EmailTemplateRegistry.register('', {
        key,
        labelKey: `emails.catalog.platform.${words}.label`,
        triggerKey: `emails.catalog.platform.${words}.trigger`,
        ...(category ? { category } : {}),
        sensitive: false,
        platformOnly: true,
        sample,
        method: '',
      }, async () => {
        const message = PluginEmailTemplateFileService.renderEmail(key, sample, await PlatformAlertLanguage.resolve());
        return { ...message, html: await FrameworkEmailLayout.wrap(manager, message).catch(() => message.html) };
      });
    }
  }
}
