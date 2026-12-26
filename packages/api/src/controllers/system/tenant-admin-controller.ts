import { Request, Response } from 'express';
import { ArchiveUploadSessionService, BaseController, CoercionUtils, Logger } from '@fromcode119/core';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';
import { FirstSiteRestart } from '@api/services/tenants/first-site-restart';

/**
 * HTTP for the Sites admin. Thin: validates the shape of the request, hands it to
 * `TenantAdminService`, maps failures to a status. Every route it serves sits behind
 * `auth.guard(['admin'])` AND `PlatformAdminGuard` in the router.
 *
 * Archives arrive through the same chunked upload session the plugin/theme/backup uploads use;
 * `preview` and `execute` take the session id, not a file.
 */
export class TenantAdminController extends BaseController {
  private static readonly ARCHIVE_EXTENSIONS = ['.tar.gz', '.tgz'];
  private readonly logger = new Logger({ namespace: 'tenant-admin' });

  private readonly firstSite: FirstSiteRestart;

  constructor(private readonly service: TenantAdminService) {
    super();
    this.firstSite = new FirstSiteRestart(() => this.service.siteCount());
  }

  async list(_req: Request, res: Response): Promise<void> {
    try {
      const tenants = await this.service.list();
      res.json({ multiTenant: this.service.multiTenant, sitesSupported: this.service.sitesSupported, tenants: tenants.map((tenant) => tenant.toJSON()), installed: this.service.installed(), currentSite: await this.service.currentDeployment() });
    } catch (error) {
      this.fail(res, error);
    }
  }

  async get(req: Request, res: Response): Promise<void> {
    try {
      res.json((await this.service.get(CoercionUtils.toString(req.params.id))).toJSON());
    } catch (error) {
      this.fail(res, error);
    }
  }

  async create(req: Request, res: Response): Promise<void> {
    try {
      const site = await this.service.create(TenantAdminController.body(req), this.actor(req));
      res.status(201).json({ ...site.toJSON(), restart: await this.firstSite.afterSiteAdded(this.actor(req)) });
    } catch (error) {
      this.fail(res, error);
    }
  }

  async update(req: Request, res: Response): Promise<void> {
    try {
      res.json((await this.service.update(CoercionUtils.toString(req.params.id), TenantAdminController.body(req), this.actor(req))).toJSON());
    } catch (error) {
      this.fail(res, error);
    }
  }

  /** One page of a site's members. Paged and searchable — a roster is unbounded. */
  async listMembers(req: Request, res: Response): Promise<void> {
    try {
      res.json(await this.service.members(CoercionUtils.toString(req.params?.id), {
        q: CoercionUtils.toString(req.query?.q),
        limit: CoercionUtils.toNumber(req.query?.limit, 0) || undefined,
        offset: CoercionUtils.toNumber(req.query?.offset, 0),
      }));
    } catch (error) {
      this.fail(res, error);
    }
  }

  async addMember(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      const roles = Array.isArray(body.roles) ? body.roles.map((role) => CoercionUtils.toString(role)) : [];
      await this.service.addMember(CoercionUtils.toString(req.params.id), CoercionUtils.toString(body.email), roles);
      res.status(201).json((await this.service.get(CoercionUtils.toString(req.params.id))).toJSON());
    } catch (error) {
      this.fail(res, error);
    }
  }

  async removeMember(req: Request, res: Response): Promise<void> {
    try {
      await this.service.removeMember(CoercionUtils.toString(req.params.id), CoercionUtils.toString(req.params.userId));
      res.json((await this.service.get(CoercionUtils.toString(req.params.id))).toJSON());
    } catch (error) {
      this.fail(res, error);
    }
  }

  async materializePages(req: Request, res: Response): Promise<void> {
    try {
      res.json(await this.service.materializePages(CoercionUtils.toString(req.params.id)));
    } catch (error) {
      this.fail(res, error);
    }
  }

  /**
   * The passphrase that seals an archive's secrets for transit, off the request body.
   *
   * Empty becomes `null` rather than an empty string: `''` would seal under a key derived from
   * nothing, which is not a secret, and would read as "sealed" to every later check.
   */
  private static passphrase(req: Request): string | null {
    return CoercionUtils.toString(TenantAdminController.body(req).transitPassphrase).trim() || null;
  }

  async exportTenant(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.service.exportTenant(CoercionUtils.toString(req.params.id), this.actor(req), TenantAdminController.passphrase(req));
      res.status(201).json({ backup: result.backup, manifest: result.manifest });
    } catch (error) {
      this.fail(res, error);
    }
  }

  async deleteTenant(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      res.json(await this.service.deleteTenant(CoercionUtils.toString(req.params.id), CoercionUtils.toString(body.confirmSlug), this.actor(req)));
    } catch (error) {
      this.fail(res, error);
    }
  }

  async changeId(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      res.json(await this.service.changeId(
        CoercionUtils.toString(req.params.id), CoercionUtils.toString(body.newId), CoercionUtils.toString(body.confirmSlug), this.actor(req),
      ));
    } catch (error) {
      this.fail(res, error);
    }
  }

  async startImportSession(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      const session = ArchiveUploadSessionService.startSession(
        CoercionUtils.toString(body.originalFilename), CoercionUtils.toNumber(body.totalSizeBytes), CoercionUtils.toNumber(body.totalChunks),
        TenantAdminController.ARCHIVE_EXTENSIONS,
      );
      res.status(201).json(session);
    } catch (error) {
      this.fail(res, error);
    }
  }

  async uploadImportChunk(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      const filePath = CoercionUtils.toString((req as Request & { file?: { path?: unknown } }).file?.path).trim();
      if (!filePath) throw new Error('chunk file is required.');
      res.status(201).json(ArchiveUploadSessionService.appendChunk(
        CoercionUtils.toString(body.uploadId), filePath, CoercionUtils.toNumber(body.chunkIndex), CoercionUtils.toNumber(body.totalChunks),
      ));
    } catch (error) {
      this.fail(res, error);
    }
  }

  async previewImport(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      const upload = ArchiveUploadSessionService.resolveUploadedArchive(CoercionUtils.toString(body.uploadId));
      const plan = await this.service.previewImport(upload.filePath, TenantAdminController.identity(body));
      res.json({ ...plan.toJSON(), archive: upload.originalFilename });
    } catch (error) {
      this.fail(res, error);
    }
  }

  async executeImport(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      const uploadId = CoercionUtils.toString(body.uploadId);
      const upload = ArchiveUploadSessionService.resolveUploadedArchive(uploadId);
      const result = await this.service.executeImport(upload.filePath, TenantAdminController.identity(body), this.actor(req), TenantAdminController.passphrase(req));
      ArchiveUploadSessionService.discardSession(uploadId);
      res.status(201).json({ ...result.toJSON(), restart: await this.firstSite.afterSiteAdded(this.actor(req)) });
    } catch (error) {
      this.fail(res, error);
    }
  }

  /**
   * Restore an archive into a deployment that has no sites yet.
   *
   * Platform-admin guarded like every other route here — it is NOT part of the unauthenticated setup
   * flow. By the time anyone can reach this an administrator exists, which is the trust boundary this
   * needs; an endpoint that writes a whole database has no business being open before one does.
   */
  async restoreStandalone(req: Request, res: Response): Promise<void> {
    try {
      const body = TenantAdminController.body(req);
      const uploadId = CoercionUtils.toString(body.uploadId);
      const upload = ArchiveUploadSessionService.resolveUploadedArchive(uploadId);
      const result = await this.service.restoreStandalone(upload.filePath, this.actor(req), TenantAdminController.passphrase(req));
      ArchiveUploadSessionService.discardSession(uploadId);
      res.status(201).json(result);
    } catch (error) {
      this.fail(res, error);
    }
  }

  async adopt(req: Request, res: Response): Promise<void> {
    try {
      const outcome = await this.service.adopt(TenantAdminController.identity(TenantAdminController.body(req)), this.actor(req));
      res.status(201).json({ ...(outcome as Record<string, unknown>), restart: await this.firstSite.afterSiteAdded(this.actor(req)) });
    } catch (error) {
      this.fail(res, error);
    }
  }

  private static body(req: Request): Record<string, unknown> {
    return (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  }

  /**
   * The identity fields adopt and import read off a request.
   *
   * `kind` and `appearance` belong here. Without them this projection silently dropped both, and
   * `TenantIdentity.from` — which REQUIRES a kind — refused every request with
   * `Tenant kind "" must be "site" or "workspace"`, whatever the operator chose. That is the whole
   * reason adopting a deployment and importing a site could not be done from the admin: the three
   * routes that use this (preview, execute, adopt) all lost the field here, while `create` passes
   * the body through and worked, which is what made it look like a form problem.
   *
   * `appearance` is passed through rather than filtered: `TenantIdentity` is the one place that
   * decides a site may not name one, and duplicating that rule here is how the two drift apart.
   */
  private static identity(body: Record<string, unknown>): Record<string, unknown> {
    const tenant = (body.tenant && typeof body.tenant === 'object' ? body.tenant : body) as Record<string, unknown>;
    return {
      id: tenant.id,
      slug: tenant.slug,
      primaryHost: tenant.primaryHost,
      hostAliases: tenant.hostAliases,
      // What each host answers with, where the operator chose. Carried through like every other
      // field: a value the form sends and this method drops is a control that does nothing.
      hostRoles: tenant.hostRoles,
      // The extension an api host answers at its root. Same reason: dropped here, the binding is lost on adopt and import.
      hostPlugins: tenant.hostPlugins,
      consolePath: tenant.consolePath,
      publicAddress: String(tenant.publicAddress ?? ''),
      state: tenant.state,
      kind: tenant.kind,
      appearance: tenant.appearance,
      // Who may see the site and whether anything leaves it. Dropped here, both fell back to their
      // defaults: a site adopted as "non-production — nothing leaves this site" was stored as PRODUCTION,
      // and would have sent real email, payments and shipments.
      visibility: tenant.visibility,
      environment: tenant.environment,
      // What the operator chose for records plugins filed under their own word for the only site.
      siteLabels: tenant.siteLabels,
    };
  }

  private actor(req: Request): Record<string, unknown> {
    const user = (req as Request & { user?: { id?: unknown; email?: unknown } }).user;
    return { userId: user?.id ?? null, email: user?.email ?? null };
  }

  private fail(res: Response, error: unknown): void {
    const message = error instanceof Error ? error.message : 'Tenant operation failed.';
    const status = CoercionUtils.toNumber((error as { statusCode?: unknown })?.statusCode) || TenantAdminController.statusFor(message);
    if (status >= 500) this.logger.error(message, error);
    // Set when adoption stopped to ask about plugins' own site labels: the screen shows them and asks.
    const siteLabels = (error as { siteLabels?: unknown })?.siteLabels;
    res.status(status).json({ error: message, ...(siteLabels ? { siteLabels } : {}) });
  }

  private static statusFor(message: string): number {
    if (/not found/i.test(message)) return 404;
    if (/already (exists|routes)|confirm|refus/i.test(message)) return 409;
    if (/required|must be|not (a valid|one of|supported)|is not a/i.test(message)) return 400;
    return 500;
  }
}
