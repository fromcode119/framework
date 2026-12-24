import { Request, Response } from 'express';
import { CoercionUtils } from '@fromcode119/core';
import { BuildSourceIdentity } from '@sources/sources/build-source-identity';
import { SharedGitTokenService } from '@sources/sources/shared-git-token-service';

/** The shared repository token's endpoints. None of them ever answers with the token. */
export class SharedGitTokenHandlers {
  constructor(private readonly tokens: SharedGitTokenService) {}

  async status(_req: Request, res: Response): Promise<void> {
    try {
      res.json(await this.tokens.status());
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to read the shared token: ' + err.message });
    }
  }

  async save(req: Request, res: Response): Promise<void> {
    try {
      res.json(await this.tokens.save({
        token: CoercionUtils.toString(req.body?.token).trim(),
        fromSource: BuildSourceIdentity.parseOrNull(req.body?.type, req.body?.slug),
        useEverywhere: CoercionUtils.toBoolean(req.body?.useEverywhere) === true,
      }));
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to save the shared token.' });
    }
  }

  async remove(_req: Request, res: Response): Promise<void> {
    try {
      res.json(await this.tokens.remove());
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to remove the shared token: ' + err.message });
    }
  }
}
