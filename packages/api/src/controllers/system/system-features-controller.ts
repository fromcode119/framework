import { Request, Response } from 'express';
import { Feature, PluginManager } from '@fromcode119/core';
import { FeatureComparisonConsole } from '@api/services/features/feature-comparison-console';
import { FeatureConsoleService } from '@api/services/features/feature-console-service';
import { FeatureParticipation } from '@api/services/features/feature-participation';

/** Settings → Who sees what, and the list a signed-in page reads of what is open to the person asking. */
export class SystemFeaturesController {
  private readonly service: FeatureConsoleService;
  private readonly comparisons: FeatureComparisonConsole;
  private readonly participation: FeatureParticipation;

  constructor(manager: PluginManager) {
    this.comparisons = new FeatureComparisonConsole(manager);
    this.service = new FeatureConsoleService(manager, this.comparisons);
    this.participation = new FeatureParticipation(manager);
  }

  /** The features open to whoever asks. Theirs alone, so nothing between keeps it. */
  async mine(req: Request, res: Response): Promise<void> {
    res.set('Cache-Control', 'private, no-store');
    res.json({ open: (await this.participation.settings(req)).features.open });
  }

  /** What a page sends when its visitor agrees to be counted, or takes it back. */
  async takePart(req: Request, res: Response): Promise<void> {
    res.set('Cache-Control', 'private, no-store');
    res.json({ part: await this.participation.takePart(req, res, req.body?.agreed === true) });
  }

  /** What a comparison can be judged by on this site, and how many people each would take. */
  async goals(req: Request, res: Response): Promise<void> {
    res.json(await this.comparisons.goals(req));
  }

  async compare(req: Request, res: Response): Promise<void> {
    const feature = this.feature(req, res);
    if (!feature) return;
    const refused = await this.service.compare(req, feature, String(req.body?.goal ?? ''), Number(req.body?.difference));
    if (refused) {
      res.status(refused === 'comparison_running' ? 409 : 400).json({ error: refused });
      return;
    }
    res.json({ feature: await this.service.one(req, feature) });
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
