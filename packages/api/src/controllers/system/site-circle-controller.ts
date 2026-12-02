import { Request, Response } from 'express';
import { AuditOutcome, BaseController, CoercionUtils, Logger, SiteCircle, SiteCircleError, SiteCircleService } from '@fromcode119/core';
import { SystemBackupRepository } from '@api/repositories/system-backup-repository';
import { SiteSupport } from '@api/services/tenants/site-support';

/** HTTP for the circles screen. Every route sits behind `auth.guard(['admin'])` AND `PlatformAdminGuard`. */
export class SiteCircleController extends BaseController {
  private readonly logger = new Logger({ namespace: 'site-circles' });

  constructor(private readonly circles: SiteCircleService, private readonly audit: SystemBackupRepository) {
    super();
  }

  async list(_req: Request, res: Response): Promise<void> {
    try {
      res.json({ circles: (await this.circles.list()).map((circle) => circle.toJSON()) });
    } catch (error) {
      this.fail(res, error);
    }
  }

  async create(req: Request, res: Response): Promise<void> {
    try {
      SiteSupport.assert();
      const circle = await this.circles.create(SiteCircleController.body(req));
      await this.record('circle.create', req, circle);
      res.status(201).json(circle.toJSON());
    } catch (error) {
      this.fail(res, error);
    }
  }

  async update(req: Request, res: Response): Promise<void> {
    try {
      const circle = await this.circles.update(CoercionUtils.toString(req.params.id), SiteCircleController.body(req));
      await this.record('circle.update', req, circle);
      res.json(circle.toJSON());
    } catch (error) {
      this.fail(res, error);
    }
  }

  async remove(req: Request, res: Response): Promise<void> {
    try {
      const circle = await this.circles.remove(CoercionUtils.toString(req.params.id));
      await this.record('circle.delete', req, circle);
      res.json(circle.toJSON());
    } catch (error) {
      this.fail(res, error);
    }
  }

  async listAdmins(req: Request, res: Response): Promise<void> {
    try {
      res.json({ admins: await this.circles.admins.list(CoercionUtils.toString(req.params.id)) });
    } catch (error) {
      this.fail(res, error);
    }
  }

  async addAdmin(req: Request, res: Response): Promise<void> {
    try {
      const email = CoercionUtils.toString(SiteCircleController.body(req).email);
      await this.circles.admins.add(CoercionUtils.toString(req.params.id), email);
      await this.recordAdmin('circle.admin.add', req, { email });
      await this.listAdmins(req, res);
    } catch (error) {
      this.fail(res, error);
    }
  }

  async removeAdmin(req: Request, res: Response): Promise<void> {
    try {
      const userId = CoercionUtils.toString(req.params.userId);
      await this.circles.admins.remove(CoercionUtils.toString(req.params.id), userId);
      await this.recordAdmin('circle.admin.remove', req, { removedUserId: userId });
      await this.listAdmins(req, res);
    } catch (error) {
      this.fail(res, error);
    }
  }

  private static body(req: Request): Record<string, unknown> {
    return (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  }

  private async record(action: string, req: Request, circle: SiteCircle): Promise<void> {
    await this.write(action, req, circle.name, circle.toJSON());
  }

  private async recordAdmin(action: string, req: Request, change: Record<string, unknown>): Promise<void> {
    await this.write(action, req, CoercionUtils.toString(req.params.id), { change });
  }

  private async write(action: string, req: Request, resource: string, details: Record<string, unknown>): Promise<void> {
    const user = (req as Request & { user?: { id?: unknown; email?: unknown } }).user;
    await this.audit.recordOperation({
      action, resource, status: AuditOutcome.ALLOWED,
      metadata: { userId: user?.id ?? null, actorEmail: user?.email ?? null, ...details },
    });
  }

  private fail(res: Response, error: unknown): void {
    const status = error instanceof SiteCircleError ? error.statusCode : 500;
    const message = error instanceof Error ? error.message : 'The circle could not be changed.';
    if (status >= 500) this.logger.error(message, error);
    res.status(status).json({ error: message });
  }
}
