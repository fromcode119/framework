import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestContextUtils } from '@core/context/request-context';
import { WorkspaceSale } from '@core/tenant/workspace-sale';
import { SoldWorkspaceSellerIntegration } from '@core/integrations/sold-workspace-seller-integration';

/**
 * A plan a site sells can include a service the site provides (its AI, metered by the plan). The workspace
 * it sold has no settings of its own for that service, so it uses the site's; for any other type, and for a
 * workspace nobody sold, nothing changes.
 */
describe('SoldWorkspaceSellerIntegration', () => {
  afterEach(() => vi.restoreAllMocks());

  const setup = (shared: boolean, configured: Record<string, boolean>) => {
    const seen: string[] = [];
    const registry: any = {
      getTypeSummary: () => ({ soldWorkspacesUseSeller: shared }),
      isUnconfigured: async () => !configured[RequestContextUtils.getTenantId() ?? ''],
      instantiate: async () => {
        seen.push(RequestContextUtils.getTenantId() ?? '');
        return { instance: { site: RequestContextUtils.getTenantId() } };
      },
    };
    const db = { withTenant: async (_id: string, fn: () => Promise<unknown>) => fn() };
    return { seen, fallback: new SoldWorkspaceSellerIntegration(db, registry) };
  };
  const inWorkspace = <T>(work: () => Promise<T>) => RequestContextUtils.storage.run({ tenantId: 'lena' }, work);

  const granted = () => vi.spyOn(WorkspaceSale, 'readPlan').mockResolvedValue({ plan: { slug: 'pro', name: 'Pro' }, limits: {}, upgradeUrl: '', attribution: '', details: {} });

  it('gives a sold workspace with none of its own the selling site’s instance, made in that site’s scope', async () => {
    vi.spyOn(WorkspaceSale, 'read').mockResolvedValue(new WorkspaceSale('shop', '1'));
    granted();
    const { seen, fallback } = setup(true, { shop: true });
    expect(await inWorkspace(() => fallback.instance('ai', true, {}))).toEqual({ site: 'shop' });
    expect(seen).toEqual(['shop']);
  });

  it('leaves the workspace’s own configuration, an unsold workspace and other types alone', async () => {
    vi.spyOn(WorkspaceSale, 'read').mockResolvedValue(new WorkspaceSale('shop', '1'));
    granted();
    expect(await inWorkspace(() => setup(true, { lena: true, shop: true }).fallback.instance('ai', true, {}))).toBeNull();
    expect(await inWorkspace(() => setup(false, { shop: true }).fallback.instance('payments', true, {}))).toBeNull();
    expect(await inWorkspace(() => setup(true, {}).fallback.instance('ai', true, {}))).toBeNull();
    vi.spyOn(WorkspaceSale, 'read').mockResolvedValue(null);
    expect(await inWorkspace(() => setup(true, { shop: true }).fallback.instance('ai', true, {}))).toBeNull();
  });

  it('gives nothing to a sold workspace that holds no plan from the site', async () => {
    vi.spyOn(WorkspaceSale, 'read').mockResolvedValue(new WorkspaceSale('shop', '1'));
    vi.spyOn(WorkspaceSale, 'readPlan').mockResolvedValue(null);
    expect(await inWorkspace(() => setup(true, { shop: true }).fallback.instance('ai', true, {}))).toBeNull();
  });
});
