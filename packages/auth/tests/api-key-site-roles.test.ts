import { describe, expect, it, vi } from 'vitest';
import { AuthManager } from '@fromcode119/auth';

/** A key request carries its owner's roles ON THE SITE it acts on, not the account's global ones. */
describe('api key requests and site roles', () => {
  it('narrows the owner to the roles held on the request site', async () => {
    const auth = new AuthManager('test-secret-123');
    const resolver = vi.fn(async () => ['customer']);
    auth.useTenantRoles(resolver);
    auth.setApiKeyValidator(async () => ({ id: '2', email: 'a@x.test', roles: ['admin'] }) as any);
    const req: any = { headers: { 'x-api-key': 'k' }, tenantId: 'acme' };

    await new Promise<void>((resolve) => { void auth.middleware()(req, {}, () => resolve()); });

    expect(resolver).toHaveBeenCalledWith('2', 'acme');
    expect(req.user.roles).toEqual(['customer']);
    expect(req.user.isApiKey).toBe(true);
  });
});
