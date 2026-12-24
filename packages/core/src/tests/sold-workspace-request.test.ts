import { describe, expect, it } from 'vitest';
import { RequestContextUtils } from '@core/context/request-context';
import { SoldWorkspaceRequest } from '@core/tenant/sold-workspace-request';

/** Which site is asked, and who is asking, come from the recorded sale: never from what the workspace sends. */
class RequestFixture {
  static readonly calls: Array<{ site: unknown; event: string; payload: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any

  static ask(workspace: string, topic: string, payload: Record<string, unknown>): Promise<unknown> {
    const db = {
      findOne: async () => (RequestContextUtils.getTenantId() === 'sold' ? { value: JSON.stringify({ sellerSiteId: 'seller', ownerUserId: '4', buyerUserId: '7' }) } : null),
      withTenant: (_id: string, work: () => unknown) => work(),
    };
    const hooks = { call: async (event: string, request: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      RequestFixture.calls.push({ site: RequestContextUtils.getTenantId(), event, payload: request });
      return { ...request, answer: 'yes' };
    } };
    return RequestContextUtils.storage.run({ tenantId: workspace }, () => new SoldWorkspaceRequest(db, hooks as any).ask(topic, payload)); // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}

describe('SoldWorkspaceRequest', () => {
  it('asks the site that sold the workspace, as its recorded buyer', async () => {
    expect(await RequestFixture.ask('sold', 'plan.overview', { buyerUserId: '99', workspaceId: 'other' })).toBe('yes');
    expect(RequestFixture.calls).toEqual([{ site: 'seller', event: 'tenants:sold-workspace:plan.overview', payload: { workspaceId: 'sold', buyerUserId: '7', payload: { buyerUserId: '99', workspaceId: 'other' }, answer: null } }]);
  });

  it('answers null for a workspace nobody sold, and refuses a topic that is not one', async () => {
    expect(await RequestFixture.ask('made-by-hand', 'plan.overview', {})).toBeNull();
    await expect(RequestFixture.ask('sold', 'plan overview:x', {})).rejects.toThrow('not a request topic');
  });
});
