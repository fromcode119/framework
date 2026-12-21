import { BackupSectionKey } from '@fromcode119/core';
import { Request, Response } from 'express';
import { NightlyBackupStore } from '@fromcode119/core';
import { BaseController } from '@fromcode119/core';
import { SystemBackupService } from '@api/services/system-backup-service';
import { CoercionUtils } from '@fromcode119/core';

export class SystemBackupController extends BaseController {
  constructor(private readonly service: SystemBackupService) {
    super();
  }

  async listBackups(req: Request, res: Response): Promise<void> {
    try {
      res.json(await this.service.listBackups(this.resolveCapabilities(req)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async createSystemBackup(req: Request, res: Response): Promise<void> {
    try {
      res.status(201).json(await this.service.createSystemBackup(this.resolveActor(req), this.readCreateRequest(req.body)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async importBackup(req: Request, res: Response): Promise<void> {
    try {
      const uploadedBackup = this.readUploadedBackup(req);
      res.status(201).json(await this.service.importBackup(this.resolveActor(req), uploadedBackup.filePath, uploadedBackup.originalFilename));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async startImportSession(req: Request, res: Response): Promise<void> {
    try {
      const payload = this.readImportSessionRequest(req.body);
      res.status(201).json(await this.service.startBackupImportSession(payload.originalFilename, payload.totalSizeBytes, payload.totalChunks));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async uploadImportChunk(req: Request, res: Response): Promise<void> {
    try {
      const payload = this.readImportChunkRequest(req);
      res.status(201).json(await this.service.uploadBackupImportChunk(payload.uploadId, payload.filePath, payload.chunkIndex, payload.totalChunks));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async completeImport(req: Request, res: Response): Promise<void> {
    try {
      const uploadId = CoercionUtils.toString(req.body?.uploadId);
      if (!uploadId) {
        throw new Error('uploadId is required.');
      }
      res.status(201).json(await this.service.completeBackupImport(this.resolveActor(req), uploadId));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async downloadBackup(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.service.resolveDownload(CoercionUtils.toString(req.params.id), this.resolveActor(req));
      if (!result.directory) {
        res.download(result.filePath, result.filename);
        return;
      }
      res.attachment(result.filename);
      res.type('application/gzip');
      const archive = NightlyBackupStore.archive(result.filePath);
      archive.on('error', () => res.destroy());
      archive.pipe(res);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async deleteBackup(req: Request, res: Response): Promise<void> {
    try {
      res.json(await this.service.deleteBackup(CoercionUtils.toString(req.params.id), this.resolveActor(req)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async previewRestore(req: Request, res: Response): Promise<void> {
    try {
      const targetKind = this.readTargetKind(req.body?.targetKind);
      res.json(await this.service.previewRestore(CoercionUtils.toString(req.params.id), targetKind, this.resolveActor(req)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  async executeRestore(req: Request, res: Response): Promise<void> {
    try {
      const targetKind = this.readTargetKind(req.body?.targetKind);
      const previewToken = CoercionUtils.toString(req.body?.previewToken);
      const confirmationText = CoercionUtils.toString(req.body?.confirmationText);
      res.json(
        await this.service.executeRestore(
          CoercionUtils.toString(req.params.id),
          targetKind,
          previewToken,
          confirmationText,
          this.resolveActor(req),
        ),
      );
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private resolveActor(req: Request): Record<string, unknown> {
    const authenticatedRequest = req as Request & {
      user?: { id?: unknown; email?: unknown; roles?: unknown[]; permissions?: unknown[] };
    };

    return {
      userId: authenticatedRequest.user?.id ?? null,
      email: authenticatedRequest.user?.email ?? null,
      roles: Array.isArray(authenticatedRequest.user?.roles) ? authenticatedRequest.user?.roles : [],
    };
  }

  private resolveCapabilities(req: Request): { canManage: boolean; canRestore: boolean } {
    return {
      canManage: this.hasPermission(req, 'system:backup:manage'),
      canRestore: this.hasPermission(req, 'system:backup:restore'),
    };
  }

  private hasPermission(req: Request, permission: string): boolean {
    const authenticatedRequest = req as Request & {
      user?: { roles?: unknown[]; permissions?: unknown[] };
    };
    const permissions = Array.isArray(authenticatedRequest.user?.permissions)
      ? authenticatedRequest.user?.permissions.map((entry) => String(entry))
      : [];
    const roles = Array.isArray(authenticatedRequest.user?.roles)
      ? authenticatedRequest.user?.roles.map((entry) => String(entry).toLowerCase())
      : [];
    return roles.includes('admin') || permissions.includes('*') || permissions.includes(permission);
  }

  private readTargetKind(value: unknown): string {
    const targetKind = String(value || '').trim();
    if (!targetKind) {
      throw new Error('targetKind is required.');
    }
    return targetKind as string;
  }

  private readCreateRequest(body: unknown): { sections?: BackupSectionKey[] } {
    if (!body || typeof body !== 'object') {
      return {};
    }

    const sections = this.readBackupSections((body as { sections?: unknown }).sections);
    return sections.length ? { sections } : {};
  }

  private readBackupSections(value: unknown): BackupSectionKey[] {
    if (value === undefined) {
      return [];
    }
    if (!Array.isArray(value)) {
      throw new Error('sections must be an array.');
    }

    const rawSections = Array.from(new Set(value.map((entry) => String(entry || '').trim()).filter(Boolean)));
    if (rawSections.some((section) => !BackupSectionKey.has(section))) {
      throw new Error('Unsupported backup section selection.');
    }

    // Hydrate the validated wire strings into enum members (the API boundary).
    return rawSections.map((section) => BackupSectionKey.resolve(section)!);
  }

  private readUploadedBackup(req: Request): { filePath: string; originalFilename: string } {
    const uploadRequest = req as Request & {
      file?: { path?: unknown; originalname?: unknown };
    };
    const filePath = String(uploadRequest.file?.path || '').trim();
    if (!filePath) {
      throw new Error('backup file is required.');
    }

    return {
      filePath,
      originalFilename: String(uploadRequest.file?.originalname || 'imported-backup.tar.gz').trim(),
    };
  }

  private readImportSessionRequest(body: unknown): { originalFilename: string; totalSizeBytes: number; totalChunks: number } {
    if (!body || typeof body !== 'object') {
      throw new Error('Import session payload is required.');
    }
    const originalFilename = String((body as { originalFilename?: unknown }).originalFilename || '').trim();
    const totalSizeBytes = Number((body as { totalSizeBytes?: unknown }).totalSizeBytes || 0);
    const totalChunks = Number((body as { totalChunks?: unknown }).totalChunks || 0);
    if (!originalFilename) {
      throw new Error('originalFilename is required.');
    }
    if (!Number.isFinite(totalSizeBytes) || totalSizeBytes <= 0) {
      throw new Error('totalSizeBytes must be greater than zero.');
    }
    if (!Number.isInteger(totalChunks) || totalChunks <= 0) {
      throw new Error('totalChunks must be a positive integer.');
    }
    return { originalFilename, totalSizeBytes, totalChunks };
  }

  private readImportChunkRequest(req: Request): { uploadId: string; filePath: string; chunkIndex: number; totalChunks: number } {
    const uploadRequest = req as Request & {
      file?: { path?: unknown };
      body?: { uploadId?: unknown; chunkIndex?: unknown; totalChunks?: unknown };
    };
    const uploadId = String(uploadRequest.body?.uploadId || '').trim();
    const filePath = String(uploadRequest.file?.path || '').trim();
    const chunkIndex = Number(uploadRequest.body?.chunkIndex || -1);
    const totalChunks = Number(uploadRequest.body?.totalChunks || 0);
    if (!uploadId) {
      throw new Error('uploadId is required.');
    }
    if (!filePath) {
      throw new Error('chunk file is required.');
    }
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
      throw new Error('chunkIndex must be a non-negative integer.');
    }
    if (!Number.isInteger(totalChunks) || totalChunks <= 0) {
      throw new Error('totalChunks must be a positive integer.');
    }
    return { uploadId, filePath, chunkIndex, totalChunks };
  }

  private handleError(res: Response, error: unknown): void {
    const message = error instanceof Error ? error.message : 'Unexpected backup operation failure.';
    const statusCode = this.resolveStatusCode(error, message);
    res.status(statusCode).json({ error: message });
  }

  private resolveStatusCode(error: unknown, message: string): number {
    const statusCode = this.readStatusCode(error);
    if (statusCode) return statusCode;
    if (message.includes('not found')) return 404;
    if (message.includes('does not exist')) return 409;
    if (message.includes('confirmation')) return 409;
    if (message.includes('Invalid') || message.includes('required') || message.includes('Unsupported')) return 400;
    if (message.includes('Only managed backups')) return 403;
    return 500;
  }

  private readStatusCode(error: unknown): number | null {
    if (!error || typeof error !== 'object') {
      return null;
    }

    const statusCode = (error as { statusCode?: unknown }).statusCode;
    return typeof statusCode === 'number' && Number.isInteger(statusCode) ? statusCode : null;
  }
}