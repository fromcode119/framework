import { describe, expect, it } from 'vitest';
import { SiteSenderEmailDriver } from '@core/integrations/site-sender-email-driver';
import { FrameworkEmailSender } from '@core/email/framework-email-sender';
import { TenantEmailPolicy } from '@core/integrations/tenant-email-policy';

/**
 * A site sending through the platform's mail server goes out under its own From once it names one,
 * and only on the messages that would otherwise carry the platform's.
 */
describe('SiteSenderEmailDriver', () => {
  const capture = () => {
    const sent: Array<Record<string, unknown>> = [];
    return { sent, driver: { send: async (options: Record<string, unknown>) => { sent.push(options); return true; } } };
  };
  const site = new FrameworkEmailSender('support@shop.test', 'Shop');

  it('puts the site sender on a message that names no From', async () => {
    const { sent, driver } = capture();
    await new SiteSenderEmailDriver(driver as any, 'notifications@platform.test', site).send({ to: 'a@b.test', subject: 's' });
    expect(sent[0].from).toBe('"Shop" <support@shop.test>');
  });

  it("replaces the platform's own address, keeping the setting's name", async () => {
    const { sent, driver } = capture();
    await new SiteSenderEmailDriver(driver as any, 'Notifications@Platform.test', site).send({ to: 'a@b.test', subject: 's', from: '"Platform" <notifications@platform.test>' });
    expect(sent[0].from).toBe('"Shop" <support@shop.test>');
  });

  it("keeps the caller's name when the setting names only an address", async () => {
    const { sent, driver } = capture();
    await new SiteSenderEmailDriver(driver as any, 'notifications@platform.test', new FrameworkEmailSender('support@shop.test')).send({ to: 'a@b.test', subject: 's', from: '"Shop" <notifications@platform.test>' });
    expect(sent[0].from).toBe('"Shop" <support@shop.test>');
  });

  it('leaves a From the caller chose deliberately alone', async () => {
    const { sent, driver } = capture();
    await new SiteSenderEmailDriver(driver as any, 'notifications@platform.test', site).send({ to: 'a@b.test', subject: 's', from: 'orders@shop.test' });
    expect(sent[0].from).toBe('orders@shop.test');
  });
});

describe('FrameworkEmailSender.parse', () => {
  it('reads the forms an operator types', () => {
    expect(FrameworkEmailSender.parse('Shop <Support@Shop.test>')?.identity).toBe('"Shop" <support@shop.test>');
    expect(FrameworkEmailSender.parse('"Shop Ltd" <support@shop.test>')?.name).toBe('Shop Ltd');
    expect(FrameworkEmailSender.parse(' support@shop.test ')?.identity).toBe('support@shop.test');
  });

  it('refuses anything without one plausible address', () => {
    for (const bad of ['', 'Shop', 'shop.test', 'a@b', 'Shop <>', 'a@b.test c@d.test', null, undefined]) {
      expect(FrameworkEmailSender.parse(bad), String(bad)).toBeNull();
    }
  });
});

describe('TenantEmailPolicy.platformSenderFor', () => {
  it("is the site's parsed sender, or null when unset, unusable or unreadable", async () => {
    const db = (value: unknown) => ({ findOne: async () => (value === undefined ? null : { value }) });
    expect((await TenantEmailPolicy.platformSenderFor(db('Shop <support@shop.test>')))?.address).toBe('support@shop.test');
    expect(await TenantEmailPolicy.platformSenderFor(db(undefined))).toBeNull();
    expect(await TenantEmailPolicy.platformSenderFor(db('nonsense'))).toBeNull();
    expect(await TenantEmailPolicy.platformSenderFor({ findOne: async () => { throw new Error('down'); } })).toBeNull();
  });
});
