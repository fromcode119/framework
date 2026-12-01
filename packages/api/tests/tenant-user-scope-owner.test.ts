import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformOwnershipService, TenantMode } from '@fromcode119/core';
import { TenantUserScope } from '@api/services/request/tenant-user-scope';

/** Further administrators reach every account except the owner's. */
describe('TenantUserScope — the owner account', () => {
  afterEach(() => { vi.restoreAllMocks(); TenantMode.reset(); });

  const scopeFor = async (callerId: number) => {
    TenantMode.configure({ tenantCount: 0, dialect: 'postgres', isolationSupported: true });
    vi.spyOn(PlatformOwnershipService.prototype, 'currentOwnerId').mockResolvedValue(1);
    return TenantUserScope.of({ user: { id: String(callerId) } }, {});
  };

  it('is nobody else’s to edit, sign out or save', async () => {
    const scope = await scopeFor(2);

    expect(scope.mayEditIdentity(1)).toBe(false);
    expect(scope.allowsSession(1, null)).toBe(false);
    expect(scope.isOwnerOfSomeoneElse(1)).toBe(true);
    expect(scope.mayEditIdentity(3)).toBe(true);
  });

  it('is the owner’s own', async () => {
    const scope = await scopeFor(1);

    expect(scope.mayEditIdentity(1)).toBe(true);
    expect(scope.isOwnerOfSomeoneElse(1)).toBe(false);
  });
});
