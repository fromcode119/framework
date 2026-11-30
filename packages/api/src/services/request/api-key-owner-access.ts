import { TenantMembershipService, TenantMode } from '@fromcode119/core';
import type { McpTokenRecord } from '@api/controllers/mcp/mcp-token-record';

/**
 * Whether a key's OWNER may still act where the key is being used. A key is never more than its owner: a token
 * for every site works only for a platform administrator, and a site's token only while its owner may enter that
 * site. Asked on every request, so a removed membership ends the key's reach at once.
 */
export class ApiKeyOwnerAccess {
  static async allows(db: unknown, record: McpTokenRecord, requestTenantId: string): Promise<boolean> {
    if (!TenantMode.isEnabled()) return true;
    const memberships = new TenantMembershipService(db as never);
    const owner = String(record.userId);
    if (record.allSites) return memberships.isPlatformAdminAccount(owner);
    return memberships.hasAccess(owner, requestTenantId || String(record.tenantId));
  }
}
