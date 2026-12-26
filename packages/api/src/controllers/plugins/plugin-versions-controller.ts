import { Request, Response } from 'express';
import { BaseController, CoercionUtils, PlatformUpdatingError, PluginConsentRequiredError, PluginManager } from '@fromcode119/core';
import { PluginsChangedSignal } from '@api/services/plugins-changed-signal';

/**
 * The versions of an installed plugin: what the marketplace offers and what this installation kept when
 * it replaced the plugin, however it arrived. A marketplace version is installed through the existing
 * install route (`?version=`); a kept one is put back here.
 */
export class PluginVersionsController extends BaseController {
  constructor(private readonly manager: PluginManager) {
    super();
  }

  async versions(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    if (!this.manager.getPlugins().some((plugin) => plugin.manifest.slug === slug)) return res.status(404).json({ error: 'Plugin not found' });
    res.json(await this.manager.versions(slug));
  }

  /** 409 with what it asks for when the kept version needs approval: it waits, and the current one keeps running. */
  async installKept(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    const version = CoercionUtils.toString((req.body as any)?.version).trim();
    if (!version) return res.status(400).json({ error: 'A version is required.' });
    if (!this.manager.getPlugins().some((plugin) => plugin.manifest.slug === slug)) return res.status(404).json({ error: 'Plugin not found' });
    try {
      await PluginsChangedSignal.around(slug, () => this.manager.installKeptVersion(slug, version));
      res.json(await this.manager.versions(slug));
    } catch (err: any) {
      if (PluginConsentRequiredError.is(err)) return res.status(409).json({ error: err.message, code: err.code, summary: err.summary });
      if (err instanceof PlatformUpdatingError) return res.status(err.statusCode).json({ error: err.message, code: err.code });
      res.status(String(err?.message || '').includes('is not kept') ? 400 : 500).json({ error: String(err?.message || err) });
    }
  }
}
