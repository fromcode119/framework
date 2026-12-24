import fs from 'fs';
import { Request, Response } from 'express';
import { BaseController, CoercionUtils, OwnCopyRecord, PluginManager } from '@fromcode119/core';
import { OwnCopyFolder } from '@api/services/own-copy/own-copy-folder';

/** Hands out a finished package to whoever holds the key its workspace was given for it. */
export class OwnCopyController extends BaseController {
  constructor(private readonly manager: PluginManager) {
    super();
  }

  /** One answer for a wrong key, an old one and a package that is gone: which it was is nobody else's business. */
  async download(req: Request, res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    const workspaceId = CoercionUtils.toString(req.params.id);
    const name = await new OwnCopyRecord(this.manager.db, workspaceId).fileFor(CoercionUtils.toString(req.query.key));
    const file = name ? OwnCopyFolder.file(workspaceId, name) : '';
    if (!file || !fs.existsSync(file)) {
      res.status(404).json({ error: 'own_copy_link_expired', message: 'This link has expired. Open the page again for a new one.' });
      return;
    }
    res.download(file, name!);
  }
}
