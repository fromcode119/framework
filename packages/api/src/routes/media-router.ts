import { BaseRouter } from '@fromcode119/core';
import multer from 'multer';
import { NextFunction, Request, Response } from 'express';
import { AuthManager } from '@fromcode119/auth';
import { PluginManager } from '@fromcode119/core';
import { MediaManager } from '@fromcode119/media';
import { MediaController } from '@api/controllers/media-controller';
import { MediaIngestService } from '@api/services/media-ingest-service';
import { MediaOverlayController } from '@api/controllers/media-overlay-controller';
import { MediaSignedController } from '@api/controllers/media-signed-controller';
import { RouteConstants } from '@fromcode119/core';

/**
 * Media management router.
 * 
 * Handles all media-related endpoints:
 * - File upload and management
 * - Folder organization
 * - File metadata updates
 * 
 * @example
 * ```typescript
 * const mediaRouter = new MediaRouter(pluginManager, authManager, mediaManager);
 * app.use('/api/media', mediaRouter.router);
 * ```
 */
export class MediaRouter extends BaseRouter {
  private controller: MediaController;
  private overlay: MediaOverlayController;
  private signed: MediaSignedController;
  private upload: multer.Multer;

  constructor(
    private manager: PluginManager,
    private auth: AuthManager,
    private mediaManager: MediaManager
  ) {
    super();
    this.controller = new MediaController(manager, mediaManager);
    this.overlay = new MediaOverlayController((manager as any).db, mediaManager);
    this.signed = new MediaSignedController(manager as any, mediaManager);
    // memoryStorage buffers the whole file in RAM — cap the size so an
    // oversized upload cannot exhaust process memory.
    this.upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: MediaIngestService.UPLOAD_MAX_BYTES },
      // Browsers send a file's name in UTF-8; read as anything else, a name beyond Latin letters is garbled.
      defParamCharset: 'utf8',
    });
  }

  /** One file, cut off at the most the library takes; over it, the answer says how much that is. */
  private readonly receive = (req: Request, res: Response, next: NextFunction): void => {
    this.upload.single('file')(req, res, (error: any) => {
      if (error?.code !== 'LIMIT_FILE_SIZE') return next(error);
      const maxBytes = MediaIngestService.UPLOAD_MAX_BYTES;
      res.status(413).json({ error: 'file_too_large', message: `The file is over ${maxBytes / (1024 * 1024)} MB.`, maxBytes });
    });
  };

  protected registerRoutes(): void {
    // Public, as `/uploads` is: an image with an extension's overlay (a watermark), made once and cached.
    this.get(RouteConstants.SEGMENTS.MEDIA_OVERLAY, this.overlay.serve);
    // Public, the signed token being the credential: one file, public or private, for minutes (`context.media.signedUrl`).
    this.get(RouteConstants.SEGMENTS.MEDIA_SIGNED, this.signed.serve);

    // File upload
    this.post(RouteConstants.SEGMENTS.MEDIA_UPLOAD, this.auth.guard(['admin']), this.receive, this.controller.upload);
    
    // File listing and management
    this.get('/', this.auth.guard(['admin', 'user']), this.controller.listFiles);
    this.patch(RouteConstants.SEGMENTS.MEDIA_ID, this.auth.guard(['admin']), this.controller.updateFile);
    this.delete(RouteConstants.SEGMENTS.MEDIA_ID, this.auth.guard(['admin']), this.controller.deleteFile);
    this.post(RouteConstants.SEGMENTS.MEDIA_ID_OPTIMIZE, this.auth.guard(['admin']), this.controller.optimizeImage);
    // The operator's own view of a private file. Admin-guarded and token-free — see `streamRaw`.
    this.get(RouteConstants.SEGMENTS.MEDIA_ID_RAW, this.auth.guard(['admin']), this.controller.streamRaw);
    
    // Folder management
    this.get(RouteConstants.SEGMENTS.MEDIA_FOLDERS, this.auth.guard(['admin', 'user']), this.controller.listFolders);
    this.get(RouteConstants.SEGMENTS.MEDIA_FOLDERS_ID_PATH, this.auth.guard(['admin', 'user']), this.controller.getFolderPath);
    this.post(RouteConstants.SEGMENTS.MEDIA_FOLDERS, this.auth.guard(['admin']), this.controller.createFolder);
    this.patch(RouteConstants.SEGMENTS.MEDIA_FOLDERS_ID, this.auth.guard(['admin']), this.controller.updateFolder);
    this.delete(RouteConstants.SEGMENTS.MEDIA_FOLDERS_ID, this.auth.guard(['admin']), this.controller.deleteFolder);
  }
}