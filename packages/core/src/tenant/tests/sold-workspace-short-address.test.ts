import { describe, expect, it } from 'vitest';
import { SoldWorkspaceShortAddress } from '@core/tenant/sold-workspace-short-address';
import { TenantRecord } from '@core/tenant/tenant-record';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * A workspace sold through its seller's customers' console has no address of its own, so the links it
 * sends go out on the seller's domain with a key naming it. The key must lead back to that workspace on
 * the seller's hosts, and to nothing anywhere else.
 */
const record = (id: string, kind: 'site' | 'workspace') =>
  TenantRecord.from({ id, slug: id, primaryHost: `${id}.example`, kind, state: 'active' });

describe('the key of a sold workspace', () => {
  it('is six lowercase letters and digits, the same every time, and names no customer', () => {
    const key = SoldWorkspaceShortAddress.keyOf('vselenski-portal');
    expect(key).toMatch(SoldWorkspaceShortAddress.KEY);
    expect(SoldWorkspaceShortAddress.keyOf('vselenski-portal')).toBe(key);
    expect(SoldWorkspaceShortAddress.keyOf('meta-review')).not.toBe(key);
  });

  it('goes right after the claimed segment', () => {
    expect(SoldWorkspaceShortAddress.withKey('/r', 'k3x9ab')).toBe('/r/k3x9ab');
    expect(SoldWorkspaceShortAddress.withKey('/r/AbCd1234', 'k3x9ab')).toBe('/r/k3x9ab/AbCd1234');
  });
});

describe('reading a short address with a key', () => {
  const claims = { r: 'comment-replies' };
  const prefix = '/api/plugins';

  it('takes the key out and gives the extension its own path back, query kept', () => {
    expect(SoldWorkspaceShortAddress.split('/api/plugins/comment-replies/r/k3x9ab/AbCd1234?x=1', prefix, claims))
      .toEqual({ key: 'k3x9ab', url: '/api/plugins/comment-replies/r/AbCd1234?x=1' });
  });

  it('is not a short address with a key when the segment is not that extension’s, or there is no key', () => {
    expect(SoldWorkspaceShortAddress.split('/api/plugins/other/r/k3x9ab/AbCd1234', prefix, claims)).toBeNull();
    expect(SoldWorkspaceShortAddress.split('/api/plugins/comment-replies/r/AbCd1234', prefix, claims)).toBeNull();
    expect(SoldWorkspaceShortAddress.split('/api/collections/x', prefix, claims)).toBeNull();
  });
});

describe('the workspace a key names', () => {
  const seller = record('keywordtodm', 'site');
  const other = record('other-site', 'site');
  const workspace = record('vselenski-portal', 'workspace');
  const key = SoldWorkspaceShortAddress.keyOf(workspace.id);
  const db = {
    withTenant: async (tenantId: string) => (tenantId === workspace.id
      ? { key: WorkspaceSale.SALE_KEY, value: JSON.stringify({ sellerSiteId: seller.id, ownerUserId: 'u1' }) }
      : null),
  };

  it('is the workspace, on a host of the site that sold it', async () => {
    expect((await SoldWorkspaceShortAddress.workspaceFor(db, seller, key, [seller, workspace, other]))?.id).toBe(workspace.id);
  });

  it('is nothing on another site’s host, for an unknown key, or for a workspace host itself', async () => {
    expect(await SoldWorkspaceShortAddress.workspaceFor(db, other, key, [seller, workspace, other])).toBeNull();
    expect(await SoldWorkspaceShortAddress.workspaceFor(db, seller, 'zzzzzz', [seller, workspace, other])).toBeNull();
    expect(await SoldWorkspaceShortAddress.workspaceFor(db, workspace, key, [seller, workspace, other])).toBeNull();
  });
});
