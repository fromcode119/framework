import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailContextProxy } from '@core/plugin/context/email';
import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';

const track = vi.fn();
vi.mock('@core/plugin/plugins-manager-resolver', () => ({
  PluginsManagerResolver: class { resolve() { return { trackEmail: track }; } },
}));

/**
 * The framework offers each non-credential message to whoever provides `email.tracking`, one recipient
 * at a time, and never lets that decide whether the mail goes out.
 */
describe('context.email.send with an email.tracking provider', () => {
  let capabilities: string[] = ['database', 'email'];
  const plugins = () => new Map([['tracker', { manifest: { slug: 'tracker', capabilities } }]]);
  const driver = { send: vi.fn(async (o: any) => o), suppress: vi.fn(), isSuppressed: vi.fn(async (a: string) => a === 'out@x.test') };
  const email = () => EmailContextProxy.createEmailProxy({ manifest: { slug: 'shop' } } as any, { integrations: { email: driver }, plugins: plugins() } as any, async () => null);

  beforeEach(() => {
    capabilities = ['database', 'email'];
    CapabilityProviderRegistry.reset();
    CapabilityProviderRegistry.provide({ capability: 'email.tracking', slug: 'tracker', namespace: 'ns' });
    track.mockReset();
    track.mockImplementation(async (r: any) => ({ html: `${r.html}<img data-for="${r.to}">` }));
    driver.send.mockClear();
  });
  afterEach(() => CapabilityProviderRegistry.reset());

  it('sends every recipient their own tracked copy', async () => {
    await email().send({ to: ['a@x.test', 'b@x.test'], subject: 'Hi', html: '<p>Hi</p>' });
    expect(driver.send).toHaveBeenCalledTimes(2);
    expect(driver.send.mock.calls[0][0]).toMatchObject({ to: 'a@x.test', html: '<p>Hi</p><img data-for="a@x.test">', sender: 'shop' });
    expect(driver.send.mock.calls[1][0]).toMatchObject({ to: 'b@x.test', html: '<p>Hi</p><img data-for="b@x.test">' });
  });

  it('ignores a provider whose manifest does not declare the email capability', async () => {
    capabilities = ['database', 'plugins:interact'];
    await email().send({ to: 'a@x.test', subject: 'Hi', html: '<p>Hi</p>' });
    expect(track).not.toHaveBeenCalled();
    expect(driver.send.mock.calls[0][0].html).toBe('<p>Hi</p>');
  });

  it('splits one string holding several addresses, so each person gets their own copy', async () => {
    await email().send({ to: 'a@x.test, b@x.test', subject: 'Hi', html: '<p>Hi</p>' });
    expect(driver.send.mock.calls.map((c: any) => c[0].to)).toEqual(['a@x.test', 'b@x.test']);
  });

  it('never offers credential mail', async () => {
    await email().send({ to: 'a@x.test', subject: 'Reset', html: '<a href="https://x.test/reset?t=1">go</a>', sensitive: true });
    expect(track).not.toHaveBeenCalled();
    expect(driver.send.mock.calls[0][0].html).toBe('<a href="https://x.test/reset?t=1">go</a>');
  });

  it('does not track an address that opted out', async () => {
    await email().send({ to: 'out@x.test', subject: 'Hi', html: '<p>Hi</p>' });
    expect(track).not.toHaveBeenCalled();
  });

  it('sends the original when the provider throws or returns nothing', async () => {
    track.mockRejectedValueOnce(new Error('boom'));
    await email().send({ to: 'a@x.test', subject: 'Hi', html: '<p>Hi</p>' });
    track.mockResolvedValueOnce(null);
    await email().send({ to: 'b@x.test', subject: 'Hi', html: '<p>Hi</p>' });
    expect(driver.send.mock.calls.map((c: any) => c[0].html)).toEqual(['<p>Hi</p>', '<p>Hi</p>']);
  });

  it('sends untouched, in one call, when nobody provides it', async () => {
    CapabilityProviderRegistry.reset();
    await email().send({ to: ['a@x.test', 'b@x.test'], subject: 'Hi', html: '<p>Hi</p>' });
    expect(driver.send).toHaveBeenCalledTimes(1);
    expect(driver.send.mock.calls[0][0].to).toEqual(['a@x.test', 'b@x.test']);
  });
});
