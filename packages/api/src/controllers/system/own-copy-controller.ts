import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { BaseController, CoercionUtils, OwnCopyRecord, PluginManager } from '@fromcode119/core';

/** Hands out a finished package to whoever holds the key its workspace was given for it. */
export class OwnCopyController extends BaseController {
  constructor(private readonly manager: PluginManager) {
    super();
  }

  /** One answer for a wrong key, an old one and a package that is gone: which it was is nobody else's business. */
  async download(req: Request, res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    const file = await new OwnCopyRecord(this.manager.db, CoercionUtils.toString(req.params.id)).fileFor(CoercionUtils.toString(req.params.token));
    if (!file || !fs.existsSync(file)) {
      res.status(404).json({ error: 'own_copy_link_expired', message: 'This link has expired. Open the page again for a new one.' });
      return;
    }
    res.download(file, path.basename(file));
  }
}
