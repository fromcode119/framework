import { Request, Response } from 'express';
import { Feature, PluginManager } from '@fromcode119/core';
import { FeatureConsoleService } from '@api/services/features/feature-console-service';

/** Settings → Who sees what, and the list a signed-in page reads of what is open to the person asking. */
export class SystemFeaturesController {
  private readonly service: FeatureConsoleService;

  constructor(manager: PluginManager) {
    this.service = new FeatureConsoleService(manager);
  }

  /** The features open to whoever asks. Theirs alone, so nothing between keeps it. */
  async mine(req: Request, res: Response): Promise<void> {
    res.set('Cache-Control', 'private, no-store');
    res.json({ open: await this.service.access.openTo((req as { user?: { id?: unknown } }).user?.id) });
  }

  async list(req: Request, res: Response): Promise<void> {
    res.json(await this.service.overview(req));
  }

  async people(req: Request, res: Response): Promise<void> {
    res.json({ people: await this.service.searchPeople(req, String(req.query?.q ?? '')) });
  }

  async save(req: Request, res: Response): Promise<void> {
    const feature = this.feature(req, res);
    if (!feature) return;
    const refused = await this.service.save(req, feature, req.body?.audience);
    if (refused) {
      res.status(400).json({ error: refused });
      return;
    }
    res.json({ feature: await this.service.one(req, feature) });
  }

  async check(req: Request, res: Response): Promise<void> {
    const feature = this.feature(req, res);
    if (!feature) return;
    const answer = await this.service.check(req, feature, String(req.body?.person ?? ''), req.body?.audience);
    if (!answer) {
      res.status(404).json({ error: 'person_unknown' });
      return;
    }
    res.json(answer);
  }

  async remove(req: Request, res: Response): Promise<void> {
    if (!(await this.service.removeUnused(req, String(req.params.id)))) {
      res.status(404).json({ error: 'feature_unknown' });
      return;
    }
    res.json({ success: true });
  }

  private feature(req: Request, res: Response): Feature | null {
    const feature = this.service.access.catalog.find(String(req.params.id));
    if (!feature) res.status(404).json({ error: 'feature_unknown' });
    return feature;
  }
}
