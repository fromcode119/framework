import { BaseRouter, RouteConstants } from '@fromcode119/core';
import { OwnCopyController } from '@api/controllers/system/own-copy-controller';

/**
 * `/system/own-copy`: a sold site's package. No session guards it and none is needed: the key is
 * made for one workspace, by its own administrator's request, and lasts an hour. It travels in the query,
 * which the access log leaves out.
 */
export class OwnCopyRouter extends BaseRouter {
  constructor(private readonly controller: OwnCopyController) {
    super();
  }

  protected registerRoutes(): void {
    this.get(RouteConstants.SEGMENTS.OWN_COPY_FILE, this.controller.download);
  }
}
