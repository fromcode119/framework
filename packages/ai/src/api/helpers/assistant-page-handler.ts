import { Request, Response } from 'express';
import { CoercionUtils, Logger } from '@fromcode119/core';
import { IControllerDeps } from '@ai/api/helpers/interfaces/controller-deps.interface';
import { ISitePageAccess } from '@ai/api/interfaces/site-page-access.interface';
import { RecordSitePath } from '@ai/api/forge/record-site-path';

/** The site's page for a path or for a record, to be shown beside the chat. `page` is null when there is none. */
export class AssistantPageHandler {
  private static readonly logger = new Logger({ namespace: 'assistant-page' });

  static async handle(req: Request, res: Response, deps: IControllerDeps, pages: ISitePageAccess): Promise<Response> {
    res.setHeader('Cache-Control', 'no-store');
    const collectionSlug = CoercionUtils.toString(req.query?.collectionSlug);
    const id = CoercionUtils.toString(req.query?.id);
    try {
      const path = collectionSlug && id
        ? await RecordSitePath.of(deps, deps.runtimeFactory.createRuntimeOptions(req), collectionSlug, id)
        : CoercionUtils.toString(req.query?.path) || '/';
      return res.json({ page: path ? await pages.read(req, path) : null });
    } catch (error: any) {
      // The chat goes on without the picture; the reason is for whoever runs the platform.
      AssistantPageHandler.logger.warn(`The site page for the assistant could not be read. ${error?.message}`);
      return res.json({ page: null });
    }
  }
}
