import { beforeEach, describe, expect, it } from 'vitest';
import { SuppressedEmailDriver } from '@core/email/suppressed-email-driver';
import { EmailSendingMeter } from '@core/email/email-sending-meter';
import { EmailGateway } from '@core/integrations/providers/email-gateway';

/** Campaigns and reminders stop before they use what the plan keeps for orders and passwords. */
describe('the sending limit of a provider plan', () => {
  let rows: any[];
  let sent: any[];
  let config: Record<string, unknown>;
  const db = {
    find: async () => [],
    insert: async (_table: string, row: any) => { rows.push({ created_at: new Date(), ...row }); },
    groupCount: async (_table: string, options: any) => {
      const counts = new Map<string, number>();
      for (const row of rows.filter((entry) => entry.created_at >= options.where.created_at.gte)) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
      return [...counts].map(([status, count]) => ({ status, count }));
    },
  };
  const driver = () => new SuppressedEmailDriver(
    { send: async (options: any) => { sent.push(options); return {}; } } as any, db, new EmailSendingMeter(db, async () => [{ config }]),
  );
  const log = (count: number, status = 'sent', hoursAgo = 1) => {
    for (let i = 0; i < count; i += 1) rows.push({ status, created_at: new Date(Date.now() - hoursAgo * 3_600_000) });
  };

  beforeEach(() => { rows = []; sent = []; config = { sendLimit: 10, sendLimitHours: 24, sendReserved: 3 }; });

  it('holds back a campaign at the reserve and still sends an order', async () => {
    log(7);
    await expect(driver().send({ to: 'a@example.com', subject: 'News', category: 'broadcast' })).rejects.toMatchObject({ code: 'email_sending_limit' });
    await driver().send({ to: 'a@example.com', subject: 'Your order' });
    expect(sent.map((email) => email.subject)).toEqual(['Your order']);
  });

  it('does not hold back an alert to the administrators, and keeps the mark off the transport', async () => {
    log(9);
    await driver().send({ to: 'a@example.com', subject: 'Alert', category: 'admin-x', essential: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty('essential');
  });

  it('counts only accepted mail inside the period', async () => {
    log(5); log(4, 'failed'); log(4, 'suppressed'); log(1, 'bounced'); log(9, 'sent', 25);
    expect(await driver().sendingUsage()).toEqual({ used: 6, hours: 24, limit: 10, reserved: 3, optionalLeft: 1 });
  });

  it('applies no limit until both the number and the period are set', async () => {
    config = { sendLimit: 10 };
    log(50);
    await driver().send({ to: 'a@example.com', subject: 'News', category: 'broadcast' });
    expect(await driver().sendingUsage()).toMatchObject({ limit: null, optionalLeft: null });
  });

  it('survives the two normalizing passes of the SMTP provider', async () => {
    config = EmailGateway.normalizeSmtpConfig(EmailGateway.normalizeSmtpConfig({ host: 'smtp.example.com', ...config }));
    expect((await driver().sendingUsage())?.limit).toBe(10);
  });
});
