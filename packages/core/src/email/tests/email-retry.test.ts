import { beforeEach, describe, expect, it } from 'vitest';
import { SuppressedEmailDriver } from '@core/email/suppressed-email-driver';
import { EmailRetryPolicy } from '@core/email/email-retry-policy';

/** An order email that meets a temporary failure is sent again; nothing is sent twice. */
describe('sending essential email again', () => {
  let rows: any[];
  let sent: any[];
  let failure: unknown;
  const matches = (row: any, where: any) => Object.entries(where).every(([key, value]) => row[key] === value);
  const db = {
    find: async () => [],
    insert: async (_table: string, row: any) => { rows.push({ id: rows.length + 1, ...row }); },
    update: async (_table: string, where: any, data: any) => { const row = rows.find((entry) => matches(entry, where)); return row ? Object.assign(row, data) : null; },
  };
  const driver = new SuppressedEmailDriver({ send: async (options: any) => { if (failure) throw failure; sent.push(options); return { messageId: '<m1>' }; } } as any, db);
  const full = () => Object.assign(new Error('550 5.4.5 Daily user sending limit exceeded'), { responseCode: 550 });

  beforeEach(() => { rows = []; sent = []; failure = null; });

  it('keeps an order when the plan is full, then sends it once with its own sender', async () => {
    failure = full();
    await expect(driver.send({ to: 'a@example.com', subject: 'Your order', html: '<p>1</p>', from: 'Shop <s@example.com>' })).resolves.toEqual({ queued: true });
    expect(rows[0]).toMatchObject({ status: 'retrying', attempts: 1 });
    failure = null;
    const stale = { ...rows[0] };
    await driver.retry(rows[0]);
    expect(await driver.retry(stale)).toBeNull();
    expect(sent).toEqual([{ to: 'a@example.com', subject: 'Your order', html: '<p>1</p>', text: undefined, from: 'Shop <s@example.com>' }]);
    expect(rows[0]).toMatchObject({ status: 'sent', retry_at: null, error: null, message_id: 'm1' });
  });

  it.each([
    ['a campaign', { category: 'broadcast' }],
    ['a sign-in link', { sensitive: true }],
  ])('does not keep %s', async (_name, extra) => {
    failure = full();
    await expect(driver.send({ to: 'a@example.com', subject: 'x', ...extra })).rejects.toThrow('5.4.5');
    expect(rows[0].status).toBe('failed');
  });

  it('fails at once when the address does not exist', async () => {
    failure = Object.assign(new Error('550 5.1.1 No such user'), { responseCode: 550 });
    await expect(driver.send({ to: 'a@example.com', subject: 'x' })).rejects.toThrow('5.1.1');
  });

  it('gives up after the last wait and says why', async () => {
    failure = full();
    let attempts = 1;
    while (EmailRetryPolicy.nextAt(attempts + 1)) attempts += 1;
    rows.push({ id: 1, status: 'retrying', attempts, to_address: 'a@example.com', subject: 'x' });
    expect(await driver.retry(rows[0])).toMatchObject({ gaveUp: true, reason: expect.stringContaining('5.4.5') });
    expect(rows[0].status).toBe('failed');
  });
});
