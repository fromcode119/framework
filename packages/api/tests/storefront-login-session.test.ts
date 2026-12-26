import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import { CookieConstants, SystemConstants, TenantMode, WorkspacePlanGrants, TenantRecord, TenantResolverService } from '@fromcode119/core';
import { AuthControllerPolicy } from '@api/controllers/auth/auth-controller-policy';

/**
 * A customer signs in on a site's storefront, end to end through the real session issuer.
 *
 * The session used to come back tied to NO site: login entered only a site the account ADMINISTERS,
 * and a customer administers nothing. The storefront then refused that session on the very next
 * request ("minted for no tenant, presented to <site>") and the customer landed on the login page
 * again. The assertion reads the tenant claim the storefront checks.
 */
const SECRET = 'test-secret';

/** One flat in-memory database: the tables the session issuer reads, keyed by name. */
class DatabaseStub {
  readonly inserted: Array<{ table: string; row: any }> = [];
  constructor(private readonly memberships: any[]) {}

  async find(table: string, query: any = {}): Promise<any[]> {
    if (table === SystemConstants.TABLE.TENANT_MEMBERSHIPS) {
      const where = query?.where ?? query ?? {};
      return this.memberships.filter((row) => Object.entries(where).every(([k, v]) => typeof v !== 'string' || row[k] === v));
    }
    return [];
  }

  async findOne(table: string, where: any = {}): Promise<any> {
    if (table === SystemConstants.TABLE.TENANT_MEMBERSHIPS) {
      return this.memberships.find((row) => row.user_id === where.user_id && row.tenant_id === where.tenant_id) ?? null;
    }
    return null;
  }

  async insert(table: string, row: any): Promise<any> {
    this.inserted.push({ table, row });
    return row;
  }

  async update(): Promise<boolean> { return true; }
  async withPlatformAdmin<T>(fn: () => Promise<T>): Promise<T> { return fn(); }
  async withTenant<T>(_tenantId: string, fn: () => Promise<T>): Promise<T> { return fn(); }
  async execute(): Promise<any[]> { return []; }
}

class SessionProbe extends AuthControllerPolicy {
  issue(req: any, res: any, user: any) {
    return this.issueLoginSession(req, res, user);
  }

  teamAccount(req: any, email: string) {
    return this.soldWorkspaceTeamAccount(req, email);
  }
}

const probe = (db: DatabaseStub) => {
  const manager: any = { db, hooks: { call: vi.fn(), emit: vi.fn(), on: vi.fn() } };
  const auth: any = {
    getUserPermissions: vi.fn().mockResolvedValue([]),
    getPermissionsForRoles: vi.fn().mockResolvedValue([]),
    generateToken: vi.fn(async (user: any, options: any) =>
      jwt.sign({ ...user, ...(options?.tenantId ? { tenantId: options.tenantId } : {}) }, SECRET, { algorithm: 'HS256', expiresIn: '5m' })),
  };
  return new SessionProbe(manager, auth);
};

const storefrontRequest = (tenantId: string) => ({
  tenantSurface: 'storefront',
  tenant: { id: tenantId },
  headers: { host: `${tenantId}.example`, 'user-agent': 'test' },
  cookies: {},
  get: (name: string) => (name.toLowerCase() === 'host' ? `${tenantId}.example` : undefined),
  path: '/api/auth/login',
  protocol: 'https',
  secure: true,
  ip: '127.0.0.1',
  socket: { remoteAddress: '127.0.0.1' },
});

const response = () => ({ cookie: vi.fn(), clearCookie: vi.fn() });

describe('a customer signing in on a storefront', () => {
  beforeEach(() => TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true }));
  afterEach(() => TenantMode.reset());

  it("gets a session tied to that storefront's site", async () => {
    const db = new DatabaseStub([{ user_id: '7', tenant_id: 'shop', roles: '["customer"]', state: 'active' }]);
    const { token } = await probe(db).issue(storefrontRequest('shop'), response(), { id: 7, email: 'buyer@example.com', roles: ['customer'] });

    expect((jwt.verify(token, SECRET) as any).tenantId).toBe('shop');
  });

  it('is not tied to a storefront whose site it has no membership in', async () => {
    const db = new DatabaseStub([]);
    const { token } = await probe(db).issue(storefrontRequest('shop'), response(), { id: 8, email: 'stranger@example.com', roles: ['customer'] });

    expect((jwt.verify(token, SECRET) as any).tenantId).toBeUndefined();
  });

  it('leaves the readable session marker in the same scope as the session cookie', async () => {
    // A site served on its apex and on www shares one domain-wide session; a marker written only on the
    // host the sign-in finished on left the other host showing the visitor as signed out.
    const db = new DatabaseStub([{ user_id: '7', tenant_id: 'shop', roles: '["customer"]', state: 'active' }]);
    const res = response();
    await probe(db).issue(storefrontRequest('shop'), res, { id: 7, email: 'buyer@example.com', roles: ['customer'] });

    const session = res.cookie.mock.calls.find((call: any[]) => call[0] === CookieConstants.CLIENT_AUTH_TOKEN);
    const marker = res.cookie.mock.calls.find((call: any[]) => call[0] === CookieConstants.CLIENT_SESSION_MARKER);
    expect(session?.[2]).toMatchObject({ httpOnly: true });
    expect(marker?.[1]).toBe('1');
    expect(marker?.[2]).toEqual({ ...session?.[2], httpOnly: false });
  });

  it('enters the site for someone on the team of a workspace it sold, holding no role and no membership there', async () => {
    vi.spyOn(WorkspacePlanGrants.prototype, 'memberOfSoldBy').mockResolvedValue(['ws-anna']);
    const db = new DatabaseStub([{ user_id: '9', tenant_id: 'ws-anna', roles: '["comment-replies-viewer"]', state: 'active' }]);
    const { token } = await probe(db).issue(storefrontRequest('shop'), response(), { id: 9, email: 'vera@example.com', roles: ['admin'] });

    const claims = jwt.verify(token, SECRET) as any;
    expect(claims.tenantId).toBe('shop');
    expect(claims.roles).toEqual([]);
    expect(claims.permissions).toEqual([]);
    expect(db.inserted.some(({ table }) => table === SystemConstants.TABLE.TENANT_MEMBERSHIPS)).toBe(false);
    vi.restoreAllMocks();
  });

  it("finds the console account of a sold workspace's team on the seller's sign-in, and no one else", async () => {
    const vera = { id: 9, email: 'vera@example.com', account_scope: 'console' };
    const db = new DatabaseStub([]);
    db.findOne = async (table: string) => (table === SystemConstants.TABLE.USERS ? vera : null);
    const sold = vi.spyOn(WorkspacePlanGrants.prototype, 'memberOfSoldBy').mockResolvedValue(['ws-anna']);

    expect(await probe(db).teamAccount(storefrontRequest('shop'), 'vera@example.com')).toBe(vera);
    expect(sold).toHaveBeenCalledWith(['shop'], '9');
    sold.mockResolvedValue([]);
    expect(await probe(db).teamAccount(storefrontRequest('shop'), 'vera@example.com')).toBeNull();
    expect(await probe(db).teamAccount({ ...storefrontRequest('shop'), tenantSurface: 'admin' }, 'vera@example.com')).toBeNull();
    vi.restoreAllMocks();
  });

  it('keeps a person the site suspended out, even when they are on the team of a workspace it sold', async () => {
    vi.spyOn(WorkspacePlanGrants.prototype, 'memberOfSoldBy').mockResolvedValue(['ws-anna']);
    const db = new DatabaseStub([{ user_id: '9', tenant_id: 'shop', roles: '["customer"]', state: 'suspended' }]);
    const { token } = await probe(db).issue(storefrontRequest('shop'), response(), { id: 9, email: 'vera@example.com', roles: [] });

    expect((jwt.verify(token, SECRET) as any).tenantId).toBeUndefined();
    db.findOne = async (table: string, where: any) => (table === SystemConstants.TABLE.USERS ? { id: 9 } : (where.tenant_id === 'shop' ? { state: 'suspended' } : null));
    expect(await probe(db).teamAccount(storefrontRequest('shop'), 'vera@example.com')).toBeNull();
    vi.restoreAllMocks();
  });

  it('knows the customers of the other sites of its circle, except those such a site suspended', async () => {
    const [shop, german] = ['shop', 'german'].map((id) => TenantRecord.from({
      id, slug: id, primary_host: `${id}.example`, state: 'active', kind: 'site', circle_id: 'c1',
      ...(id === 'shop' ? { host_aliases: '["app.example"]', host_roles: '{"app.example":"customer-console"}' } : {}),
    }));
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveById: async () => shop, list: async () => [shop, german] } as never);
    vi.spyOn(WorkspacePlanGrants.prototype, 'memberOfSoldBy').mockImplementation(async (sellers) => ([sellers].flat().includes('german') ? ['ws-anna'] : []));
    const rows = [{ user_id: '9', tenant_id: 'ws-anna', roles: '[]', state: 'active' }];
    const db = new DatabaseStub(rows);
    db.findOne = async (table: string) => (table === SystemConstants.TABLE.USERS ? { id: 9 } : null);
    expect(await probe(db).teamAccount(storefrontRequest('shop'), 'vera@example.com')).toEqual({ id: 9 });
    rows.push({ user_id: '9', tenant_id: 'german', roles: '[]', state: 'suspended' });
    expect(await probe(db).teamAccount(storefrontRequest('shop'), 'vera@example.com')).toBeNull();
    vi.restoreAllMocks();
  });
});
