import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApplicationUrlUtils } from '@core/utils/application-url-utils';
import { RequestContextUtils } from '@core/context/request-context';
import { SiteBaseUrl } from '@core/tenant/site-base-url';
import { TenantMode } from '@core/tenant/tenant-mode';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantHostRole } from '@core/tenant/tenant-host-role';
import { WorkspaceSale } from '@core/tenant/workspace-sale';
import { SoldWorkspaceShortAddress } from '@core/tenant/sold-workspace-short-address';

/**
 * The absolute address a link in an EMAIL should point at.
 *
 * Every such link was built from the deployment's configured URL — the PLATFORM's host, which carries
 * no tenant. The recipient clicked, landed where tenancy could not resolve them, and the link 404'd;
 * one of them was a legally required unsubscribe.
 *
 * The scheme is the interesting part. A tenant record holds hosts and no scheme, and inventing one
 * breaks a real deployment either way — local serves http, production https — so it is READ from the
 * address this installation already declares for the same app. Everything that cannot be answered
 * falls back to that platform URL, because a relative link in an email is worse than a link to the
 * platform.
 */

/** The app URLs as Settings would hold them — the only place a platform address comes from. */
const urls: Record<string, string> = {};
ApplicationUrlUtils.registerAppUrlSettingsReader((app) => urls[app] || null);

const withUrls = (frontend: string, api: string) => {
  urls[ApplicationUrlUtils.FRONTEND_APP] = frontend;
  urls[ApplicationUrlUtils.API_APP] = api;
};

const tenant = (primaryHost: string, aliases: string[] = []) => ({
  id: 'my-site',
  primaryHost,
  apiHosts: () => [primaryHost, ...aliases].filter((h) => h.startsWith('api.')),
});

const wire = (record: any) => {
  SiteBaseUrl.registerDatabase({} as never);
  vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveById: async () => record } as never);
};

const inSite = <T>(tenantId: string, fn: () => Promise<T>): Promise<T> =>
  RequestContextUtils.storage.run({ tenantId } as any, fn);

const multiTenant = () => TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });

afterEach(() => {
  SiteBaseUrl.reset();
  TenantMode.reset();
  vi.restoreAllMocks();
  for (const key of Object.keys(urls)) delete urls[key];
});

describe('a site’s own base URL', () => {
  it('answers on the SITE’s host, not the platform’s', async () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(tenant('shop.customer.example'));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('https://shop.customer.example');
  });

  it('takes the SCHEME this deployment declares, rather than assuming one', async () => {
    // Local development serves http. Assuming https here would produce a link nothing can open.
    multiTenant();
    withUrls('http://frontend.framework.local', 'http://api.framework.local');
    wire(tenant('shop.framework.local'));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('http://shop.framework.local');
  });

  it('uses the site’s api. alias for an API link, which is a different host', async () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(tenant('shop.customer.example', ['api.customer.example']));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.API_APP)))
      .toBe('https://api.customer.example');
  });

  it('falls back to the site’s own host when it has no api. alias', async () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(tenant('shop.customer.example'));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.API_APP)))
      .toBe('https://shop.customer.example');
  });

  it('answers with the PLATFORM’s URL when no site is bound', async () => {
    // A boot, a timer, a background job. There is no site to be "the site".
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(tenant('shop.customer.example'));

    expect(await SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)).toBe('https://platform.example');
  });

  it('leaves a single-site deployment alone', async () => {
    withUrls('https://only.example', 'https://api.only.example');
    wire(tenant('shop.customer.example'));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('https://only.example');
  });

  it('falls back when the site cannot be resolved', async () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(null);

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('https://platform.example');
  });

  it('falls back when the site has no host recorded', async () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(tenant(''));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('https://platform.example');
  });

  it('takes the scheme from another declared app when the frontend has no URL of its own', async () => {
    // A multi-site platform configures its console and api but no single storefront address.
    multiTenant();
    withUrls('', '');
    urls[ApplicationUrlUtils.ADMIN_APP] = 'https://console.platform.example';
    wire(tenant('fromcode.example'));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('https://fromcode.example');
  });

  it('invents NOTHING when the deployment declares no URL to take a scheme from', async () => {
    // The whole answer would be a guess: the host is known, the scheme is not.
    multiTenant();
    withUrls('', '');
    delete urls[ApplicationUrlUtils.ADMIN_APP];
    wire(tenant('shop.customer.example'));

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP))).toBe('');
  });

  it('falls back rather than throwing when the lookup fails', async () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    SiteBaseUrl.registerDatabase({} as never);
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({
      resolveById: async () => { throw new Error('connection reset'); },
    } as never);

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('https://platform.example');
  });

  it('answers with the platform’s URL before the database is wired', async () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');

    expect(await inSite('my-site', () => SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP)))
      .toBe('https://platform.example');
  });
});

describe('a named site’s base URL, for display', () => {
  it('answers on that site’s host without needing a request context', async () => {
    multiTenant();
    withUrls('http://frontend.framework.local', 'http://api.framework.local');
    wire(tenant('shop.framework.local'));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('http://shop.framework.local');
  });

  it('keeps the port the deployment is reached on, which a site\u2019s host does not carry', async () => {
    multiTenant();
    withUrls('http://console.stack.localhost:8203', 'http://console.stack.localhost:8203');
    wire(tenant('shop.stack.localhost'));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('http://shop.stack.localhost:8203');
  });

  it('answers NOTHING, not the platform’s URL, when the site has no host', async () => {
    // A screen that says "this site is served at …" must not print the platform's host.
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(tenant(''));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('');
  });

  it('answers nothing on a single-site deployment', async () => {
    withUrls('https://platform.example', 'https://api.platform.example');
    wire(tenant('shop.customer.example'));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('');
  });
});

/**
 * Which host a site's STOREFRONT is reached on, now that a host's role is declared.
 *
 * A site may declare its primary host as its own console. A shop link built from the primary host
 * then opened the console — an email's "view your order", and the admin's Preview button.
 */
describe('a site’s storefront host follows its declared roles', () => {
  const record = (over: Record<string, unknown>) => TenantRecord.from({
    id: 'my-site', slug: 'my-site', primary_host: 'shop.customer.example', host_aliases: '[]',
    state: 'active', visibility: 'public', kind: 'site', ...over,
  });

  it('skips a primary host declared as the console', async () => {
    multiTenant();
    withUrls('https://platform.example', '');
    wire(record({
      primary_host: 'backend.customer.example',
      host_aliases: '["shop.customer.example"]',
      host_roles: '{"backend.customer.example":"admin"}',
    }));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('https://shop.customer.example');
  });

  it('answers the primary host when it is the storefront, as before', async () => {
    multiTenant();
    withUrls('https://platform.example', '');
    wire(record({ host_aliases: '["www.customer.example"]' }));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('https://shop.customer.example');
  });

  it('keeps the primary host for a workspace, which declares no storefront', async () => {
    multiTenant();
    withUrls('https://platform.example', '');
    wire(record({ kind: 'workspace', primary_host: 'team.customer.example' }));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('https://team.customer.example');
  });

  it('answers the host declared as the console for an admin link, not the storefront', async () => {
    multiTenant();
    withUrls('https://platform.example', '');
    wire(record({
      host_aliases: '["portal.customer.example"]',
      host_roles: '{"portal.customer.example":"admin"}',
    }));

    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.ADMIN_APP)).toBe('https://portal.customer.example');
  });
});

describe('the console of a site another site sold', () => {
  const sold = TenantRecord.from({ id: 'my-site', slug: 'my-site', primary_host: 'mine.seller.example', host_aliases: '[]', state: 'active' });
  const seller = (roles: string) => TenantRecord.from({ id: 'seller', slug: 'seller', primary_host: 'seller.example', host_aliases: '["app.seller.example"]', host_roles: roles, state: 'active' });
  const wireSale = (site: TenantRecord, owner: TenantRecord, sale: WorkspaceSale | null) => {
    SiteBaseUrl.registerDatabase({} as never);
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveById: async (id: string) => (id === 'seller' ? owner : site) } as never);
    vi.spyOn(WorkspaceSale, 'read').mockResolvedValue(sale);
  };
  const sale = new WorkspaceSale('seller', '7');

  it('is the seller\'s customers\' console, where its buyer signs in; the storefront stays its own', async () => {
    multiTenant();
    withUrls('https://platform.example', '');
    wireSale(sold, seller('{"app.seller.example":"customer-console"}'), sale);
    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.ADMIN_APP)).toBe('https://app.seller.example');
    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.FRONTEND_APP)).toBe('https://mine.seller.example');
  });

  it('is its own host when the seller has no such console, nobody sold it, or it declares a console host', async () => {
    multiTenant();
    withUrls('https://platform.example', '');
    wireSale(sold, seller('{}'), sale);
    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.ADMIN_APP)).toBe('https://mine.seller.example');
    wireSale(sold, seller('{"app.seller.example":"customer-console"}'), null);
    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.ADMIN_APP)).toBe('https://mine.seller.example');
    const own = TenantRecord.from({ id: 'my-site', slug: 'my-site', primary_host: 'mine.seller.example', host_aliases: '["backend.mine.example"]', host_roles: '{"backend.mine.example":"admin"}', state: 'active' });
    wireSale(own, seller('{"app.seller.example":"customer-console"}'), sale);
    expect(await SiteBaseUrl.forSite('my-site', ApplicationUrlUtils.ADMIN_APP)).toBe('https://backend.mine.example');
  });
});

describe('the console an operator reports being on', () => {
  const hosts: Record<string, any> = {
    'shop.customer.example': { id: 'my-site', isWorkspace: false },
    'console.agency.example': { id: 'agency', isWorkspace: true },
    'other.customer.example': { id: 'other-site', isWorkspace: false },
  };
  const wireHosts = () => {
    SiteBaseUrl.registerDatabase({} as never);
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveByHost: async (host: string) => hosts[host] ?? null } as never);
  };

  it('is kept for the platform console, the site itself and a workspace', async () => {
    multiTenant();
    urls[ApplicationUrlUtils.ADMIN_APP] = 'https://console.platform.example';
    wireHosts();
    expect(await SiteBaseUrl.consoleOrigin('https://console.platform.example', 'my-site')).toBe('https://console.platform.example');
    expect(await SiteBaseUrl.consoleOrigin('https://shop.customer.example', 'my-site')).toBe('https://shop.customer.example');
    expect(await SiteBaseUrl.consoleOrigin('https://console.agency.example', 'my-site')).toBe('https://console.agency.example');
  });

  it('is refused for a foreign host, another site, a downgraded scheme or garbage', async () => {
    multiTenant();
    urls[ApplicationUrlUtils.ADMIN_APP] = 'https://console.platform.example';
    wireHosts();
    expect(await SiteBaseUrl.consoleOrigin('https://evil.example', 'my-site')).toBe('');
    expect(await SiteBaseUrl.consoleOrigin('https://other.customer.example', 'my-site')).toBe('');
    expect(await SiteBaseUrl.consoleOrigin('http://shop.customer.example', 'my-site')).toBe('');
    expect(await SiteBaseUrl.consoleOrigin('not a url', 'my-site')).toBe('');
  });
});

describe('the customers\' console of the site that sold a workspace', () => {
  const seller = { id: 'product', isWorkspace: false, roleFor: (host: string) => (host === 'app.product.example' ? TenantHostRole.CUSTOMER_CONSOLE : TenantHostRole.STOREFRONT) };
  const wireSeller = () => {
    SiteBaseUrl.registerDatabase({} as never);
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveByHost: async (host: string) => (host.endsWith('product.example') ? seller : null) } as never);
    vi.spyOn(WorkspaceSale, 'read').mockImplementation(async (_db, id) => (id === 'ws-ana' ? new WorkspaceSale('product', '7') : id === 'ws-other' ? new WorkspaceSale('another-seller', '8') : null));
  };

  it('is kept for a workspace that site sold, so a connection comes back to the console it started on', async () => {
    multiTenant();
    urls[ApplicationUrlUtils.ADMIN_APP] = 'https://console.platform.example';
    wireSeller();
    expect(await SiteBaseUrl.consoleOrigin('https://app.product.example', 'ws-ana')).toBe('https://app.product.example');
  });

  it('is refused for a workspace another site sold, an unsold one, or the seller\'s storefront host', async () => {
    multiTenant();
    urls[ApplicationUrlUtils.ADMIN_APP] = 'https://console.platform.example';
    wireSeller();
    expect(await SiteBaseUrl.consoleOrigin('https://app.product.example', 'ws-other')).toBe('');
    expect(await SiteBaseUrl.consoleOrigin('https://app.product.example', 'ws-none')).toBe('');
    expect(await SiteBaseUrl.consoleOrigin('https://shop.product.example', 'ws-ana')).toBe('');
  });
});

describe('the console path a site serves its console on', () => {
  const site = (consolePath: string, storefrontHosts: string[]) => ({
    id: 'my-site',
    isWorkspace: false,
    consolePath,
    roleFor: (host: string) => (storefrontHosts.includes(host) ? TenantHostRole.STOREFRONT : TenantHostRole.ADMIN),
  });
  const wireHost = (record: any) => {
    SiteBaseUrl.registerDatabase({} as never);
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveByHost: async () => record } as never);
  };

  it('is named for the site’s own storefront host, so an OAuth return reaches the console session', async () => {
    multiTenant();
    wireHost(site('/admin', ['shop.customer.example']));
    expect(await SiteBaseUrl.consoleMount('https://shop.customer.example', 'my-site')).toBe('/admin');
  });

  it('is nothing on a dedicated console host, another site, a workspace or a site without one', async () => {
    multiTenant();
    wireHost(site('/admin', ['shop.customer.example']));
    expect(await SiteBaseUrl.consoleMount('https://console.customer.example', 'my-site')).toBe('');
    expect(await SiteBaseUrl.consoleMount('https://shop.customer.example', 'other-site')).toBe('');
    expect(await SiteBaseUrl.consoleMount('not a url', 'my-site')).toBe('');
    vi.restoreAllMocks();
    wireHost({ ...site('/admin', ['shop.customer.example']), isWorkspace: true });
    expect(await SiteBaseUrl.consoleMount('https://shop.customer.example', 'my-site')).toBe('');
    vi.restoreAllMocks();
    wireHost(site('', ['shop.customer.example']));
    expect(await SiteBaseUrl.consoleMount('https://shop.customer.example', 'my-site')).toBe('');
  });

  it('is nothing on a single-site deployment', async () => {
    wireHost(site('/admin', ['shop.customer.example']));
    expect(await SiteBaseUrl.consoleMount('https://shop.customer.example', 'my-site')).toBe('');
  });
});

describe('the short address of a workspace sold through a customers\' console', () => {
  const seller = TenantRecord.from({ id: 'product', slug: 'product', primary_host: 'product.example', host_aliases: JSON.stringify(['app.product.example', 'api.product.example']), host_roles: JSON.stringify({ 'app.product.example': 'customer-console', 'api.product.example': 'api' }), state: 'active', kind: 'site' });
  const sold = TenantRecord.from({ id: 'ws-ana', slug: 'ana', primary_host: 'ana.platform.example', state: 'active', kind: 'workspace' });
  const byHand = TenantRecord.from({ id: 'ws-own', slug: 'own', primary_host: 'own.platform.example', state: 'active', kind: 'workspace' });
  const records: Record<string, TenantRecord> = { product: seller, 'ws-ana': sold, 'ws-own': byHand };

  const wireAll = () => {
    multiTenant();
    withUrls('https://platform.example', 'https://api.platform.example');
    SiteBaseUrl.registerDatabase({} as never);
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveById: async (id: string) => records[id] ?? null } as never);
    vi.spyOn(WorkspaceSale, 'read').mockImplementation(async (_db, id) => (id === 'ws-ana' ? new WorkspaceSale('product', '7') : null));
  };

  it('is on the seller\'s own domain, with the workspace\'s key in front of the code', async () => {
    wireAll();
    const key = SoldWorkspaceShortAddress.keyOf('ws-ana');
    expect(await inSite('ws-ana', () => SiteBaseUrl.shortUrlForCurrentSite('/r'))).toBe(`https://product.example/r/${key}`);
    expect(await inSite('ws-ana', () => SiteBaseUrl.shortUrlForCurrentSite('/r/AbCd1234'))).toBe(`https://product.example/r/${key}/AbCd1234`);
  });

  it('is on its own address for a workspace nobody sold, and on the seller\'s domain, not its api host, for the seller itself', async () => {
    wireAll();
    expect(await inSite('ws-own', () => SiteBaseUrl.shortUrlForCurrentSite('/r'))).toBe('https://own.platform.example/r');
    expect(await inSite('product', () => SiteBaseUrl.shortUrlForCurrentSite('/r/AbCd1234'))).toBe('https://product.example/r/AbCd1234');
    expect(await inSite('product', () => SiteBaseUrl.apiUrlForCurrentSite('/api/plugins/x/hook'))).toBe('https://api.product.example/plugins/x/hook');
  });
});
