import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailTemplateRegistry } from '@core/email/email-template-registry';
import { FrameworkAlertCatalog } from '@core/email/framework-alert-catalog';
import { RequestContextUtils } from '@core/context/request-context';

const manager = {
  db: { findOne: async (_table: string, where: Record<string, unknown>) => (where.key === 'platform_name' ? { value: 'Fromcode' } : null) },
};

describe('FrameworkAlertCatalog', () => {
  afterEach(() => {
    EmailTemplateRegistry.clear();
    vi.restoreAllMocks();
  });

  it('draws every platform alert inside the operator frame, the way it is sent', async () => {
    FrameworkAlertCatalog.register(manager);
    const entries = EmailTemplateRegistry.listForCurrentTenant();
    expect(entries.map((entry) => entry.id)).toEqual(expect.arrayContaining([
      'platform:edge-scanner-stopped', 'platform:monitoring-incident', 'platform:plugin-health-notification',
      'platform:plugin-approval-waiting', 'platform:certificate-expiry', 'platform:plugin-telemetry-digest',
    ]));
    for (const entry of entries) {
      const email = await entry.render(entry.sample);
      expect(email.subject, entry.id).not.toBe('');
      expect(email.html, entry.id).toContain('>Fromcode</span>');
    }
  });

  it('is not listed in a site\'s console: the alerts go to the platform\'s administrators', () => {
    FrameworkAlertCatalog.register(manager);
    vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue('shop');
    expect(EmailTemplateRegistry.listForCurrentTenant()).toEqual([]);
    expect(EmailTemplateRegistry.get('platform:edge-scanner-stopped')).toBeUndefined();
  });
});
