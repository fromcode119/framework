import { afterEach, describe, expect, it, vi } from 'vitest';
import { PersonNotifier } from '@core/notifications/person-notifier';
import { SmsContextProxy } from '@core/plugin/context/sms';

describe('context.sms.send', () => {
  const sms = (send: () => Promise<void>, configured = true) => {
    vi.spyOn(PersonNotifier.prototype, 'sender').mockResolvedValue({ configured, send } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    return SmsContextProxy.createSmsProxy({ manifest: { slug: 'one' } } as any, {} as any); // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  afterEach(() => vi.restoreAllMocks());

  it('hands one message to the site\'s provider', async () => {
    const send = vi.fn(async () => undefined);
    expect(await sms(send).send({ to: '+447700900142', body: ' On our way ' })).toEqual({ sent: true });
    expect(send).toHaveBeenCalledWith({ to: '+447700900142', body: 'On our way' });
  });

  it('says it was not sent without a provider, a number or a text', async () => {
    const send = vi.fn(async () => undefined);
    expect(await sms(send, false).send({ to: '+447700900142', body: 'x' })).toEqual({ sent: false });
    expect(await sms(send).send({ to: 'home', body: 'x' })).toEqual({ sent: false });
    expect(await sms(send).send({ to: '+447700900142', body: ' ' })).toEqual({ sent: false });
    expect(send).not.toHaveBeenCalled();
  });
});
