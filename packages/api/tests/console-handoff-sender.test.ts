import { describe, expect, it, vi } from 'vitest';
import { TenantRecord, TenantResolverService } from '@fromcode119/core';
import { AuthControllerConsoleHandoff } from '@api/controllers/auth/auth-controller-console-handoff';

/** The entry into the console insists the browser came from the site that issued the key. */
const main = TenantRecord.from({ id: 'main', slug: 'main', primary_host: 'example.com', state: 'active', kind: 'site', circle_id: 'c1' });
const german = (circle: string) => TenantRecord.from({ id: 'de', slug: 'de', primary_host: 'de.example.com', state: 'active', kind: 'site', public_address: 'example.com/de', circle_id: circle });

const cameFrom = async (referer: string, site: TenantRecord): Promise<boolean> => {
  vi.spyOn(TenantResolverService.prototype, 'resolveById').mockResolvedValue(site);
  vi.spyOn(TenantResolverService.prototype, 'list').mockResolvedValue([main, site]);
  const self = { db: { withPlatformAdmin: (fn: () => unknown) => fn() } };
  try {
    return await (AuthControllerConsoleHandoff.prototype as any).cameFromSite.call(self, { get: () => referer }, 'de');
  } finally {
    vi.restoreAllMocks();
  }
};

describe('the page a console key is opened from', () => {
  it('is the issuing site\'s own host, or its place under another site\'s address', async () => {
    expect(await cameFrom('https://de.example.com/account', german('c1'))).toBe(true);
    expect(await cameFrom('https://example.com/de/login', german('c1'))).toBe(true);
    // A browser that sends the origin alone cannot say more.
    expect(await cameFrom('https://example.com/', german('c1'))).toBe(true);
  });

  it('is not another page of the shared host, nor any page of a host that does not show the site', async () => {
    expect(await cameFrom('https://example.com/fr/login', german('c1'))).toBe(false);
    expect(await cameFrom('https://example.com/de/login', german(''))).toBe(false);
    expect(await cameFrom('https://elsewhere.example/de/login', german('c1'))).toBe(false);
    expect(await cameFrom('', german('c1'))).toBe(false);
  });
});
