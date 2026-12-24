import { Request, Response } from 'express';
import { I18nResponseBody } from '@api/services/system/i18n-response-body';
import { PlatformAccessResolver } from '@api/services/request/platform-access-resolver';
import { TenantConnectionScope } from '@fromcode119/database';
import { ClientRuntimeConstants, ContentPreviewAccessUtils, DeploymentKind, FrameworkReleaseSource, PluginState, PluginTenantAccess, SystemUpdateService } from '@fromcode119/core';
import { SelfUpdateScreenService } from '@api/services/system/self-update-screen-service';
import { ResolvedDocResponseService } from '@api/services/resolved-doc-response-service';
import { SystemControllerRuntime } from '@api/controllers/system/system-controller-runtime';
import { CoercionUtils, HookEventUtils, RequestContextUtils, RequestServerTiming } from '@fromcode119/core';
import { SitePreviewViewer } from '@api/services/tenants/site-preview-viewer';

export class SystemRuntimeController {
  constructor(private readonly runtime: SystemControllerRuntime) {}

  /**
   * May THIS request read the whole container's journal?
   *
   * Being a platform admin answers WHO, not WHERE. An operator who has entered a site is acting as
   * that site: the console is headed with its name, and everything else on the page is its own. The
   * platform marker also CLEARS the bound tenant (`runAsPlatformAdmin` passes `tenantId = null`), so
   * escalating on the role alone put every other customer's log lines — and the platform's own
   * untenanted boot lines — on that site's dashboard. The whole-container view belongs to the
   * platform scope, which is where the operator asks for it.
   */
  private async readsWholeContainer(req: Request): Promise<boolean> {
    if (String((req as any).tenantId || '').trim()) return false;
    return new PlatformAccessResolver(this.runtime.db).isPlatformAdmin(req);
  }

  async getActivity(req: Request, res: Response) {
    return this.runtime.restController.getGlobalActivity(this.runtime.manager.getCollections(), req, res);
  }

  async getShortcodes(req: Request, res: Response) {
    const docs = await this.runtime.shortcodes.getRegisteredShortcodes();
    res.json({ docs, totalDocs: docs.length });
  }

  async renderShortcodes(req: Request, res: Response) {
    try {
      const result = await this.runtime.shortcodes.render(req.body.content, {
        user: (req as any).user,
        maxShortcodes: req.body.maxShortcodes,
      });
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async getLogs(req: Request, res: Response) {
    try {
      const query = {
        page: parseInt(req.query.page as string, 10),
        limit: parseInt(req.query.limit as string, 10),
        search: req.query.search as string, people: req.query.people === '1',
      };
      // Same rule as the audit trail below: the journal is tenant-scoped by policy, and only a
      // PLATFORM admin IN THE PLATFORM SCOPE asks to read across every site.
      const platformAdmin = await this.readsWholeContainer(req);
      res.json(platformAdmin
        ? await this.runtime.db.withPlatformAdmin(() => this.runtime.system.getLogs(query))
        : await this.runtime.system.getLogs(query));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async getAuditLogs(req: Request, res: Response) {
    try {
      const query = {
        page: parseInt(req.query.page as string, 10),
        limit: parseInt(req.query.limit as string, 10),
        search: req.query.search as string,
        status: req.query.status as string,
      };
      // The trail is tenant-scoped by policy, so this request already sees only the site it is acting
      // in. A PLATFORM admin standing IN THE PLATFORM SCOPE is the exception and asks for it
      // explicitly: this is the security log of the whole container, and an operator investigating an
      // incident cannot be made to enter each site in turn. Inside a site it stays that site's trail.
      // The marker lives on the connection for this read alone.
      const platformAdmin = await this.readsWholeContainer(req);
      res.json(platformAdmin
        ? await this.runtime.db.withPlatformAdmin(() => this.runtime.system.getAuditLogs(query))
        : await this.runtime.system.getAuditLogs(query));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async checkUpdate(req: Request, res: Response) {
    try {
      // "Check for updates" pressed by hand looks the releases up now, not from the last answer.
      if (CoercionUtils.toBoolean(req.query.refresh)) FrameworkReleaseSource.refresh();
      res.json(await new SelfUpdateScreenService(this.runtime.db).describe(await SystemUpdateService.checkUpdate()));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async applyUpdate(req: Request, res: Response) {
    try {
      res.json(DeploymentKind.isImage ? await new SelfUpdateScreenService(this.runtime.db).request(CoercionUtils.toBoolean(req.body?.restart)) : await SystemUpdateService.applyUpdate());
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async getDataSources(req: Request, res: Response) {
    try {
      const docs = this.runtime.manager.getCollections().map((collection) => ({
        slug: collection.slug,
        shortSlug: collection.shortSlug || collection.slug,
        label: (collection as any).label || collection.slug,
        hidden: !!collection.admin?.hidden,
      }));
      res.json({ docs, totalDocs: docs.length });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async queryDataSource(req: Request, res: Response) {
    try {
      const source = CoercionUtils.toString(req.query?.source) || CoercionUtils.toString(req.body?.source) || CoercionUtils.toString(req.query?.slug) || CoercionUtils.toString(req.body?.slug);
      if (!source) {
        return res.status(400).json({ error: 'source is required' });
      }

      const collection = this.runtime.manager.getCollections().find((item: any) => {
        return item.slug === source || item.shortSlug === source || item.unprefixedSlug === source;
      });
      if (!collection) {
        return res.status(404).json({ error: `Unknown data source: ${source}` });
      }

      const mergedQuery = { ...(req.query as any), ...(req.body || {}) } as any;
      delete mergedQuery.source;
      const data = await this.runtime.restController.find(collection, {
        query: mergedQuery,
        user: (req as any).user,
        locale: (req as any).locale,
        headers: req.headers,
        cookies: (req as any).cookies,
      });
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async getI18n(req: Request, res: Response) {
    const locale = (req.query.locale as string) || 'en';
    // The plugins THIS SITE runs, not every plugin on the box. A translation bundle names the plugin
    // it belongs to and carries its user-facing copy — feature names, button labels, error text — so
    // shipping the lot told a visitor which other customers' products are installed and what they
    // say. Filtered on the same axis as every other plugin listing; in platform scope, or on a
    // single-tenant deployment, it is unchanged.
    const activeSlugs = new Set(
      this.runtime.manager.getPlugins()
        .filter((plugin) => plugin.state === PluginState.ACTIVE)
        .filter((plugin) => PluginTenantAccess.isVisibleForCurrentTenant(plugin))
        .map((plugin) => plugin.manifest.slug)
    );
    // Only a site's own pages say they are the storefront; the console and the server render read it whole.
    const i18n = (this.runtime.manager as any).i18n;
    const forVisitor = req.get(ClientRuntimeConstants.CLIENT_HEADER) === ClientRuntimeConstants.CLIENT_TYPES.FRONTEND_UI;
    res.vary(ClientRuntimeConstants.CLIENT_HEADER);
    res.vary('Accept-Encoding');
    res.type('application/json');
    if (!req.acceptsEncodings('gzip')) {
      res.send(I18nResponseBody.for(i18n, locale, activeSlugs, forVisitor));
      return;
    }
    res.setHeader('Content-Encoding', 'gzip');
    res.send(I18nResponseBody.gzip(i18n, locale, activeSlugs, forVisitor));
  }

  async resolveSlug(req: Request, res: Response) {
    try {
      const slug = req.query.slug as string;
      if (!slug) {
        return res.status(400).json({ error: 'Slug is required' });
      }

      // Preview is decided by the SESSION, never by the query string. `?preview=1`/`?draft=1` used to
      // be OR-ed in here, so any anonymous visitor could read every draft by asking for one.
      RequestServerTiming.handlerReached();
      const viewer = await RequestServerTiming.step('resolve-viewer', () => this.contentViewer(req));
      const previewing = ContentPreviewAccessUtils.canPreviewUnpublished(viewer);
      const result = await this.runtime.resolution.resolveSlug(slug, {
        user: viewer,
        preview: previewing,
        locale: req.query.locale as string,
        fallback_locale: req.query.fallback_locale as string,
        locale_mode: req.query.locale_mode as string,
      });

      if (!result) {
        if (CoercionUtils.toBoolean(req.query.missed)) this.reportMissed(slug, req);
        return res.status(404).json({ error: 'Not found' });
      }
      // `preview` tells the storefront this answer was read with the operator's preview rights, so it
      // can say so on screen: a page a visitor may not see must never look like the live one.
      const normalized = ResolvedDocResponseService.normalizeResult(result);
      res.json(previewing ? { ...normalized, preview: true } : normalized);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  /**
   * The storefront's LAST lookup before it answers 404 says so (`missed=1`) and carries the visitor's
   * `referer` / `user-agent`; every earlier lookup of the same request (the slash variant, the account
   * base) does not, so one visitor 404 is one event. The listener — a 404 log — owns what is kept.
   */
  private reportMissed(slug: string, req: Request): void {
    this.runtime.manager.hooks.emit(HookEventUtils.HOOK_EVENTS.RESOLUTION_MISSED, {
      path: `/${CoercionUtils.toString(slug).trim().replace(/^\/+/, '')}`,
      referrer: CoercionUtils.toString(req.get('referer')).trim(),
      userAgent: CoercionUtils.toString(req.get('user-agent')).trim(),
    });
  }

  /** Which plugin's design a storefront page shows while its content is empty — for the page editor. */
  async getPageDesign(req: Request, res: Response) {
    try {
      const collection = CoercionUtils.toString(req.query.collection).trim();
      const id = CoercionUtils.toString(req.query.id).trim();
      if (!collection || !id) {
        return res.status(400).json({ error: 'collection and id are required' });
      }
      const design = await this.runtime.resolution.findPageDesign(collection, id, (req as any).user);
      res.json({ design });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async getEvents(req: Request, res: Response) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    // Give the request's pooled connection back BEFORE the stream starts.
    //
    // A tenant-bound request holds one client for as long as the response is open, and this response
    // never closes — it is the admin's event stream. Every page load opens another, so a handful of
    // navigations checked out the whole pool and every later request waited for a client that could
    // only come back when the operator closed the tab. The api answered untenanted routes and nothing
    // else, which reads as "the admin went white".
    //
    // It stayed invisible until admin sessions actually carried a site: with no tenant there was no
    // scope, and the scope's client is taken LAZILY on the first statement, so a stream that queries
    // nothing held nothing. The scope stays open here — a later statement would take a fresh client
    // and set the tenant again — this only gives back the one nothing is using.
    await TenantConnectionScope.releaseCurrent();
    // Writing to a destroyed socket THROWS, and a throw inside a hook callback or a timer has no
    // caller to catch it — it becomes an uncaughtException and takes the process down. `close` does not
    // fire for every abrupt teardown, so the write itself has to be the thing that gives up.
    const stop = () => {
      clearInterval(heartbeat);
      this.runtime.manager.hooks.off('system:hmr:reload', handler);
    };
    const write = (chunk: string) => {
      try {
        res.write(chunk);
      } catch {
        stop();
      }
    };
    const handler = (data: any) => write(`data: ${JSON.stringify(data)}\n\n`);
    this.runtime.manager.hooks.on('system:hmr:reload', handler);
    const heartbeat = setInterval(() => write(': heartbeat\n\n'), 15000);
    // Reap the stream from BOTH ends. `req`'s close is the documented client-abort signal, but behind a
    // reverse proxy the api often never sees it — six streams were opened during one burst of admin
    // navigation and not one closed, until the browser hit its per-host connection limit and every
    // other api call queued behind them. `res`'s close fires when the underlying connection goes, and
    // the heartbeat below is the backstop: a write to a socket nobody is reading eventually fails.
    req.on('close', stop);
    res.on('close', stop);
    if (res.closed || res.destroyed) stop(); // left while this was awaiting: no close will follow
  }

  async sendTestTelemetryEmail(req: Request, res: Response) {
    try {
      const user = ((req as any).user || {}) as { id?: string | number; email?: string; roles?: string[] };
      const result = await (this.runtime.manager as any).sendTestEmailTelemetry({
        id: user.id,
        email: user.email,
        roles: Array.isArray(user.roles) ? user.roles : [],
      });
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Failed to send telemetry test email' });
    }
  }

  /**
   * Who this resolve reads as: the signed-in user, or — on a site's own host, where the console session
   * never arrives — the administrator whose preview session this browser holds. Without the second,
   * every admin Preview of a draft answered "Page not found".
   */
  private async contentViewer(req: Request): Promise<unknown> {
    const user = (req as any).user;
    if (user) return user;
    const tenantId = CoercionUtils.toString(RequestContextUtils.getTenantId());
    return new SitePreviewViewer(this.runtime.db).of(tenantId, req);
  }
}
