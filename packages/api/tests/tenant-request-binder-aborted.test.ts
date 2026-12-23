import { EventEmitter } from 'events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntegrationTenantAccess, PluginTenantAccess, SiteLocaleAccess, TenantThemeAccess } from '@fromcode119/core';
import { TenantRequestBinder } from '@api/server/tenant-request-binder';

/** The scope holds a database connection until it returns, so it has to return for every request. */
class AbortedRequestFixture {
  static async bind(res: EventEmitter & { closed?: boolean }, warm: () => Promise<void>): Promise<() => boolean> {
    vi.spyOn(PluginTenantAccess, 'warm').mockImplementation(warm as never);
    vi.spyOn(TenantThemeAccess, 'warm').mockResolvedValue(undefined as never);
    vi.spyOn(IntegrationTenantAccess, 'warm').mockResolvedValue(undefined as never);
    vi.spyOn(SiteLocaleAccess, 'warm').mockResolvedValue(undefined as never);
    let released = false;
    const db = {
      withTenant: async <T>(_id: string, fn: () => Promise<T>) => {
        const result = await fn();
        released = true;
        return result;
      },
    };
    await new TenantRequestBinder(db, { error: () => undefined })
      .bind({} as never, res, 'en', { id: 'site-a' } as never, () => undefined, 'admin');
    await new Promise((resolve) => setImmediate(resolve));
    return () => released;
  }
}

describe('TenantRequestBinder releases the site scope', () => {
  afterEach(() => vi.restoreAllMocks());

  it('when the client went away before the scope was opened', async () => {
    const res = new EventEmitter() as EventEmitter & { closed?: boolean };
    const released = await AbortedRequestFixture.bind(res, async () => {
      res.closed = true;
      res.emit('close');
    });
    expect(released()).toBe(true);
  });

  it('when the response ends afterwards, and not before', async () => {
    const res = new EventEmitter();
    const released = await AbortedRequestFixture.bind(res, async () => undefined);
    expect(released()).toBe(false);
    res.emit('finish');
    await new Promise((resolve) => setImmediate(resolve));
    expect(released()).toBe(true);
  });
});
