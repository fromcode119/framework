import { Request, Response } from 'express';
import { CoercionUtils, PlatformOwnershipService, TenantMembershipService } from '@fromcode119/core';
import { RequestParamUtils } from '@api/utils/request-param-utils';
import type { SystemControllerRuntime } from '@api/controllers/system/system-controller-runtime';

/** The platform seats on an account: its one owner, and the further administrators the owner appoints. */
export class SystemPlatformSeatController {
  constructor(private readonly runtime: SystemControllerRuntime) {}

  /** Makes the account a further platform administrator, or takes that away. The service allows the owner only. */
  async setAdministrator(req: Request, res: Response) {
    try {
      const id = RequestParamUtils.relationId(req, res, 'user');
      if (id === null) return;
      const callerId = CoercionUtils.toRelationId((req as any).user?.id);
      await new PlatformOwnershipService(this.runtime.db).setAdministrator(callerId, id, req.body?.enabled === true);
      res.json({ success: true });
    } catch (error: any) {
      res.status(CoercionUtils.toNumber(error?.statusCode) || 500).json({ error: error.message });
    }
  }

  async describe(req: Request, userId: number): Promise<{ owner: boolean; administrator: boolean; mayManage: boolean }> {
    const ownership = new PlatformOwnershipService(this.runtime.db);
    const callerId = CoercionUtils.toRelationId((req as any).user?.id);
    return {
      owner: await ownership.isOwner(userId),
      administrator: await new TenantMembershipService(this.runtime.db as never).isPlatformAdminAccount(String(userId)),
      mayManage: await ownership.isOwner(callerId),
    };
  }
}
