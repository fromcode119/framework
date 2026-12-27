import { CoercionUtils } from '@core/utils/coercion-utils';
import { RequestContextUtils } from '@core/context/request-context';
import { HookManager } from '@core/hooks/hook-manager';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * A sold workspace putting a request to the site that sold it, and getting that site's answer.
 *
 * The one way across the two sites' separation, and it only goes one way: from a workspace to its own
 * recorded seller. Which workspace asks and who bought it come from the sale the platform wrote, so a
 * workspace can speak only for itself. The seller's plugins answer in the seller's own scope, on its own
 * tenant-bound connection, by the hook `tenants:sold-workspace:<topic>`.
 */
export class SoldWorkspaceRequest {
  static readonly HOOK_PREFIX = 'tenants:sold-workspace:';
  /** The most a request may carry, as JSON. */
  static readonly PAYLOAD_MAX = 65536;
  private static readonly TOPIC = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly hooks: Pick<HookManager, 'call'>,
  ) {}

  async ask(topic: string, payload: Record<string, unknown>): Promise<unknown> {
    const workspaceId = RequestContextUtils.getTenantId();
    if (!workspaceId) return null;
    const body = SoldWorkspaceRequest.checked(topic, payload);
    const sale = await WorkspaceSale.read(this.db, workspaceId);
    if (!sale || sale.sellerSiteId === workspaceId) return null;
    const request = { workspaceId, buyerUserId: sale.buyerUserId, payload: body, answer: null as unknown };
    const answered = await RequestContextUtils.storage.run({ tenantId: sale.sellerSiteId }, () =>
      this.db.withTenant(sale.sellerSiteId, () => this.hooks.call(`${SoldWorkspaceRequest.HOOK_PREFIX}${topic}`, request)));
    return (answered as { answer?: unknown } | undefined)?.answer ?? null;
  }

  /** The payload of a request from one site to another, refused when the topic or its size is not one. */
  static checked(topic: string, payload: Record<string, unknown>): Record<string, unknown> {
    if (!SoldWorkspaceRequest.TOPIC.test(CoercionUtils.toString(topic))) throw new Error(`"${topic}" is not a request topic: use lowercase words joined by dots or dashes.`);
    const body = CoercionUtils.toObject(payload);
    if (JSON.stringify(body).length > SoldWorkspaceRequest.PAYLOAD_MAX) throw new Error('The request to the other site is too large.');
    return body;
  }
}
