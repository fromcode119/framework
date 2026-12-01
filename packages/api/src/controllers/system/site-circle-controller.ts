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

  private static body(req: Request): Record<string, unknown> {
    return (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  }

  private async record(action: string, req: Request, circle: SiteCircle): Promise<void> {
    const user = (req as Request & { user?: { id?: unknown; email?: unknown } }).user;
    await this.audit.recordOperation({
      action, resource: circle.name, status: AuditOutcome.ALLOWED,
      metadata: { userId: user?.id ?? null, email: user?.email ?? null, ...circle.toJSON() },
    });
  }

  private fail(res: Response, error: unknown): void {
    const status = error instanceof SiteCircleError ? error.statusCode : 500;
    const message = error instanceof Error ? error.message : 'The circle could not be changed.';
    if (status >= 500) this.logger.error(message, error);
    res.status(status).json({ error: message });
  }
}
