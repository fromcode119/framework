import { Request } from 'express';
import { TenantKind, TenantResolverService } from '@fromcode119/core';
import { AuthControllerBoundScopeLook } from '@api/controllers/auth/auth-controller-bound-scope-look';
import { ConsoleSiteChoice } from '@api/controllers/auth/console-site-choice';
import { RequestTenantService } from '@api/services/request/request-tenant-service';

/** Which site a person's console opens on, and remembering where they have been ({@link ConsoleSiteChoice}). */
export class AuthControllerConsoleEntry extends AuthControllerBoundScopeLook {
  /** The site to open for this request's address and person among `sites`, or undefined when there are none. */
  protected async consoleEntrySite(req: Request, visited: readonly string[], sites: ReadonlyArray<{ id: string; kind: string }>): Promise<string | undefined> {
    if (!sites.length) return undefined;
    return ConsoleSiteChoice.choose({
      sites: sites.map((site) => ({ id: site.id, isWorkspace: TenantKind.parse(site.kind)?.isWorkspace === true })),
      addressSiteId: await this.addressSite(req),
      visited,
    });
  }

  protected async visitedConsoleSites(userId: string): Promise<string[]> {
    return ConsoleSiteChoice.visited(await this.getMetaValue(ConsoleSiteChoice.key(userId)));
  }

  /** Never fails the sign-in or the switch it follows: what is lost is only the order of a list. */
  protected async rememberConsoleSite(userId: string, siteId: string): Promise<void> {
    try {
      const visited = await this.visitedConsoleSites(userId);
      if (visited[0] === siteId) return;
      await this.upsertMeta(ConsoleSiteChoice.key(userId), JSON.stringify(ConsoleSiteChoice.visit(visited, siteId)));
    } catch (error: unknown) {
      this.logger.warn(`[auth] the last opened site was not remembered: ${String((error as Error)?.message ?? error)}`);
    }
  }

  /** The site that owns the address the console was opened at, or null (a host of the platform's own). */
  protected async addressSite(req: Request): Promise<string | null> {
    for (const host of RequestTenantService.hostCandidates(req)) {
      const site = await TenantResolverService.shared(this.db).resolveByHost(host);
      if (site) return site.id;
    }
    return null;
  }
}
