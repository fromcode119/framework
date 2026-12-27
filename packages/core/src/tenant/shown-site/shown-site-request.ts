import { RequestContextUtils } from '@core/context/request-context';
import { HookManager } from '@core/hooks/hook-manager';
import { SoldWorkspaceRequest } from '@core/tenant/sold-workspace-request';
import { ShownSites } from '@core/tenant/shown-site/shown-sites';
import { CoercionUtils } from '@core/utils/coercion-utils';

/**
 * The site that owns an address handing something that arrived there to the site shown under one of its
 * paths, and getting that site's answer.
 *
 * It goes one way, and only to a site the platform itself serves under this one's address: a site cannot
 * name any other. The receiving site's plugins answer in that site's own scope, on its own tenant-bound
 * connection, by the hook `tenants:shown-site:<topic>`.
 */
export class ShownSiteRequest {
  static readonly HOOK_PREFIX = 'tenants:shown-site:';

  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly hooks: Pick<HookManager, 'call'>,
  ) {}

  async ask(path: string, topic: string, payload: Record<string, unknown>): Promise<unknown> {
    const ownerId = RequestContextUtils.getTenantId();
    if (!ownerId) return null;
    const body = SoldWorkspaceRequest.checked(topic, payload);
    const site = await new ShownSites(this.db).at(ownerId, CoercionUtils.toString(path));
    if (!site) return null;
    const request = { fromSiteId: ownerId, payload: body, answer: null as unknown };
    const answered = await RequestContextUtils.storage.run({ tenantId: site.id }, () =>
      this.db.withTenant(site.id, () => this.hooks.call(`${ShownSiteRequest.HOOK_PREFIX}${topic}`, request)));
    return (answered as { answer?: unknown } | undefined)?.answer ?? null;
  }
}
