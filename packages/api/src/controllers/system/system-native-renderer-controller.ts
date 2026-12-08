import { Request, Response } from 'express';
import { FrontendSsrStatusService, RequestContextUtils } from '@fromcode119/core';

/**
 * Settings → General → Server rendering: what the storefront found when it tried the native renderer on
 * this site's pages — whether lyite.js can run the site's theme and plugins, and how its pages compared
 * with Node's. The storefront keeps it in memory; the api asks it for the site the operator stands in.
 */
export class SystemNativeRendererController {
  async show(_req: Request, res: Response): Promise<void> {
    try {
      res.json(await FrontendSsrStatusService.readNative(RequestContextUtils.getTenantId() ?? ''));
    } catch (error) {
      res.status(500).json({ error: String((error as Error)?.message || error) });
    }
  }
}
