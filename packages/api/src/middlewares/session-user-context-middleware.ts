import { Logger, RequestContextUtils, VisitorPass } from '@fromcode119/core';

/**
 * Records the signed-in account's id on the request context (`IRequestStore.sessionUserId`), and beside it the
 * pass of a visitor who agreed to be counted (`IRequestStore.visitorPass`).
 *
 * The request context is what code running for the request — an isolated plugin's calls back into
 * the host among it — can read; `req.user` is not. Without this a framework service could tell which
 * site a request was for but never which person, so a capability minted for one operator could be
 * finished by anyone who got hold of it (`context.platform`'s connect tickets).
 *
 * Runs after authentication. Writes onto the request's own store, as `ConsoleLocaleMiddleware` does.
 */
export class SessionUserContextMiddleware {
  private static readonly logger = new Logger({ namespace: 'features' });

  constructor(private readonly passes: Pick<VisitorPass, 'read'>) {}

  middleware() {
    return async (req: any, _res: unknown, next: () => void): Promise<void> => {
      const store = RequestContextUtils.storage.getStore();
      const userId = String(req.user?.id ?? '').trim();
      if (store && userId) store.sessionUserId = userId;
      // A pass that cannot be checked is no pass: the visitor sees the usual site.
      const visitorPass = await this.passes.read(req.cookies).catch((error) => {
        SessionUserContextMiddleware.logger.warn(`A visitor pass could not be checked: ${error instanceof Error ? error.message : String(error)}`);
        return '';
      });
      if (store && visitorPass) store.visitorPass = visitorPass;
      next();
    };
  }
}
