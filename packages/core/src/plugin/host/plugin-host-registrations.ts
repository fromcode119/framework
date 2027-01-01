import { Request, Response, NextFunction } from 'express';
import { PluginSitesForEach } from '@core/plugin/tenant/plugin-sites-for-each';
import { RequestContextUtils } from '@core/context/request-context';
import { CoreServices } from '@core/services/core-services';
import { McpRegistryProvider } from '@core/mcp/mcp-registry-provider';
import { MiddlewareStage } from '@core/enums/middleware-stage.enum';
import { AccessLevel } from '@core/plugin/context/enums/access-level.enum';
import { ApiPermissionRequirement } from '@core/plugin/context/api-permission-requirement';
import { PluginGuestHttp } from '@core/plugin/host/plugin-guest-http';
import { PluginHostHttpProxy } from '@core/plugin/host/plugin-host-http-proxy';
import { IPluginGuestRegistration } from '@core/plugin/host/interfaces/plugin-guest-registration.interface';
import { IRequestStore } from '@core/context/interfaces/request-store.interface';
import { PluginContext } from '@core/plugin/plugin-context';
import { PluginGuestRegistrationKind } from '@core/plugin/host/enums/plugin-guest-registration-kind.enum';
import { PluginInvocationKind } from '@core/plugin/host/enums/plugin-invocation-kind.enum';
import { PluginHostState } from '@core/plugin/host/plugin-host-state';
import { TenantPluginRuntimePolicy } from '@core/plugin/tenant/tenant-plugin-runtime-policy';
import { SitePluginHookDelivery } from '@core/plugin/tenant/site-plugin-hook-delivery';
import { PluginHostDeclaredRoutes } from '@core/plugin/host/plugin-host-declared-routes';

/**
 * The host's stand-ins for what the guest registered: each one is registered on the REAL context
 * (so every platform gate — active, enabled for the tenant, access level, capability, rate limit —
 * still applies) and, when it fires, hands the work to the guest under a fresh invocation token.
 *
 * Routes are forwarded over HTTP to the guest's socket by path; everything else is a message.
 * Registrations survive a guest restart: a route is registered on Express once and forwards to
 * whichever guest process is current; hook/middleware stand-ins are dropped and re-registered when
 * the restarted guest runs `onInit` again.
 */
export class PluginHostRegistrations {
  private readonly routes = new Set<string>();
  /**
   * Each mounted route's descriptor, by `method path`. Express mounts a route once, so a newer process
   * of the plugin — an upgrade, or the move to a newer extension-host — that declares the same route
   * differently updates it here; the platform gate and the response cache read it per request.
   */
  private readonly descriptors = new Map<string, { access: AccessLevel | ApiPermissionRequirement | undefined; anonymousCache: boolean; platform: boolean; whilePrivate: boolean; feature?: string }>();
  /** Declared routes a catch-all forwarder steps aside for (see PluginHostDeclaredRoutes). */
  private readonly declared: PluginHostDeclaredRoutes;
  private readonly hooks = new Map<string, { event: string; handler: (...args: any[]) => unknown }>();
  private readonly platformHooks = new Map<string, { event: string; handler: (...args: any[]) => unknown }>();
  /** Each scheduled task's handler id in the CURRENT process, by task name; cleared when it is replaced. */
  private readonly schedulerIds = new Map<string, string>();
  /** The tasks the replaced process had registered, until the next one has registered its own. */
  private replacedTasks: string[] = [];
  /** The worker is registered on the queue once; its handler id is the CURRENT process's, set per boot. */
  private jobWorkerHandlerId: string | null = null;

  constructor(
    private readonly slug: string,
    private readonly proxy: PluginHostHttpProxy,
    private readonly invoke: (kind: string, handlerId: string, args: unknown[], store: IRequestStore | undefined) => Promise<unknown>,
    private readonly forwardRequest: (req: Request, res: Response, next: NextFunction, targetPath?: string, originalUrl?: string) => Promise<void>,
    private readonly db: { withTenant<T>(tenantId: string, fn: () => Promise<T>): Promise<T> },
    /** Runs a declaration (`PluginDeclarations`) on the plugin's context, as the call it used to be. */
    private readonly declare: (steps: NonNullable<IPluginGuestRegistration['steps']>, root: string | undefined) => Promise<unknown>,
    /** Whether the plugin's process is up to be asked. */
    private readonly isRunning: () => boolean,
  ) {
    this.declared = new PluginHostDeclaredRoutes(slug);
  }

  /**
   * Applies one registration. Most answer nothing; `tenants-for-each` answers a count, which the
   * host returns to the guest so `context.tenants.forEach` can report how many sites it ran for.
   */
  /** `invoke` defaults to the current process; a per-site run started while a replacement initialises goes to THAT one. */
  apply(context: PluginContext, registration: IPluginGuestRegistration, invoke: (kind: string, handlerId: string, args: unknown[], store: IRequestStore | undefined) => Promise<unknown> = this.invoke): void | Promise<number | undefined> {
    TenantPluginRuntimePolicy.assertRegistration(this.slug, registration);
    switch (registration.kind) {
      case String(PluginGuestRegistrationKind.ROUTE.value): return this.route(context, registration);
      case String(PluginGuestRegistrationKind.USE.value): return this.use(context, registration);
      case String(PluginGuestRegistrationKind.MIDDLEWARE.value): return this.middleware(context, registration);
      case String(PluginGuestRegistrationKind.HOOK.value): return this.hook(context, registration);
      case String(PluginGuestRegistrationKind.HOOK_OFF.value): return this.hookOff(context, registration);
      case String(PluginGuestRegistrationKind.PLUGINS_ON.value): return this.pluginsOn(context, registration);
      case String(PluginGuestRegistrationKind.SCHEDULER.value): return this.scheduler(context, registration);
      case String(PluginGuestRegistrationKind.TENANTS_FOR_EACH.value): return this.tenantsForEach(registration, invoke);
      case String(PluginGuestRegistrationKind.JOB_WORKER.value): return this.jobWorker(context, registration);
      case String(PluginGuestRegistrationKind.MCP_TOOLS.value): return this.mcpTools(context, registration);
      case String(PluginGuestRegistrationKind.GATE.value): return this.gate(registration);
      case String(PluginGuestRegistrationKind.CANONICAL_PATH.value): return this.canonicalPath(registration);
      // Awaited so the plugin's `await context.collections.register(…)` still means "it is registered";
      // what the method returned stays here — nothing a plugin declares depends on it.
      case String(PluginGuestRegistrationKind.DECLARATION.value): return this.declare(registration.steps ?? [], registration.root).then(() => undefined);
      default: throw new Error(`unknown registration kind "${(registration as any).kind}"`);
    }
  }

  /** Before a restarted guest re-runs onInit: forget the function stand-ins it will register again. */
  resetForRestart(context: PluginContext): void {
    for (const { event, handler } of this.hooks.values()) context.hooks.off(event, handler as any);
    this.hooks.clear();
    this.replacedTasks = [...this.schedulerIds.keys()];
    this.schedulerIds.clear();
    // `context.plugins` had no `off`, so this optional call removed nothing: every relaunch left the old
    // guest's `plugins:ready` subscribers on the bus, and each later `plugins:ready` invoked handler ids
    // the new process never issued ("guest: unknown handler"), a few hundred errors per mass relaunch.
    for (const { event, handler } of this.platformHooks.values()) context.plugins.off(event, handler as any);
    this.platformHooks.clear();
    // The context's `mcp` proxy clears the plugin's tools only on the FIRST registration of its
    // lifetime — right for the in-process disable/enable cycle it was written for, wrong for a guest
    // that is relaunched under the SAME context: its second boot re-registered every tool and the
    // registry refused with "already registered", so a restarted plugin lost its MCP
    // tools until the api restarted. The host owns the guest's registrations, so it clears them here.
    McpRegistryProvider.get().unregisterOwner(this.slug);
  }

  private relativePath(fullPath: string): string {
    const prefix = `/${this.slug}/`;
    return fullPath.startsWith(prefix) ? fullPath.slice(prefix.length) : fullPath.replace(/^\//, '');
  }

  private route(context: PluginContext, registration: IPluginGuestRegistration): void {
    const method = String(registration.method || 'get');
    const key = `${method} ${registration.path}`;
    // Undeclared stays undeclared (`access` undefined): the platform gate treats it as admin-only.
    const access = PluginHostRegistrations.reviveAccess(registration.access);
    const anonymousCache = registration.anonymousCache === true;
    const mounted = this.descriptors.get(key);
    if (mounted) {
      mounted.access = access;
      mounted.anonymousCache = anonymousCache;
      mounted.feature = registration.feature;
      return;
    }
    // `platform` is fixed by the path (PluginPlatformRoute), and `whilePrivate` by the first mount (the
    // gate's list is written then), so a redeclaration flips neither.
    const descriptor = { access, anonymousCache, platform: registration.platform === true, whilePrivate: registration.whilePrivate === true, feature: registration.feature };
    this.descriptors.set(key, descriptor);
    this.routes.add(key);
    this.declared.add(method, String(registration.path));
    (context.api as any)[method](
      this.relativePath(String(registration.path)),
      descriptor,
      (req: Request, res: Response, next: NextFunction) => this.forwardRequest(req, res, next),
    );
  }

  private use(context: PluginContext, registration: IPluginGuestRegistration): void {
    const key = `use ${registration.path}`;
    if (this.routes.has(key)) return;
    this.routes.add(key);
    context.api.use(this.relativePath(String(registration.path)), (req: Request, res: Response, next: NextFunction) => {
      // A route the plugin declared on its own goes on to that route, with its gate and cache.
      if (this.declared.declares(req.method, `${req.baseUrl || ''}${req.path || ''}`)) return next();
      return this.forwardRequest(req, res, next);
    });
  }

  private middleware(context: PluginContext, registration: IPluginGuestRegistration): void {
    const config = registration.middleware;
    if (!config || !registration.handlerId) return;
    const target = `${PluginGuestHttp.MIDDLEWARE_PATH}/${encodeURIComponent(registration.handlerId)}`;
    context.api.registerMiddleware({
      id: config.id,
      priority: config.priority,
      stage: MiddlewareStage.resolve(config.stage),
      // The api decides which requests reach the plugin's process at all.
      pathIncludes: Array.isArray(config.pathIncludes) ? config.pathIncludes.map(String) : undefined,
      handler: (req: Request, res: Response, next: NextFunction) => { void this.forwardRequest(req, res, next, target, req.originalUrl); },
    });
  }

  private hook(context: PluginContext, registration: IPluginGuestRegistration): void {
    const id = String(registration.handlerId);
    const event = String(registration.event);
    const handler = this.standIn(id, event);
    this.hooks.set(id, { event, handler });
    context.hooks.on(event, handler as any);
  }

  /**
   * Hands a hook to the guest. `plugins:ready` is the one event a plugin whose process is down is not
   * asked about: when the extension-host comes back, each plugin's relaunch says `plugins:ready` again,
   * and the ones still waiting their turn used to answer every one of those with an ERROR and a stack
   * trace — dozens per recovery, burying real errors. Nothing is lost by not asking: a relaunch applies
   * the plugin's new stand-ins BEFORE it says `plugins:ready` naming that plugin, so each one hears it
   * once it is back. Every other event still fails loudly: skipping it would drop the work it carries.
   */
  private standIn(id: string, event: string): (payload: unknown, ev: string) => unknown {
    return (payload: unknown, ev: string) => {
      if (event === PluginHostState.PLUGINS_READY_EVENT && !this.isRunning()) return undefined;
      const store = RequestContextUtils.storage.getStore();
      return SitePluginHookDelivery.deliver(this.slug, ev || event, payload, (delivered) => this.invoke('hook', id, [delivered, ev], store));
    };
  }

  /** `context.plugins.on(event, handler)`: the manager's own bus, no tenant gate — exactly what in-process plugins get. */
  private pluginsOn(context: PluginContext, registration: IPluginGuestRegistration): void {
    const id = String(registration.handlerId);
    const event = String(registration.event);
    const handler = this.standIn(id, event);
    this.platformHooks.set(id, { event, handler });
    context.plugins.on(event, handler as any);
  }

  /**
   * `context.tenants.forEach` for an ISOLATED plugin.
   *
   * The loop runs on the HOST: entering a site's scope means binding a database connection, and the
   * guest has none of its own. Each turn invokes the guest's handler with the store this run is in,
   * so the work the guest does lands in the right site — the same forwarding a scheduled task uses.
   */
  private async tenantsForEach(registration: IPluginGuestRegistration, invoke: (kind: string, handlerId: string, args: unknown[], store: IRequestStore | undefined) => Promise<unknown>): Promise<number> {
    const id = String(registration.handlerId);
    return PluginSitesForEach.run(this.slug, this.db, `guest:${id}:tenants.forEach`, async () => {
      await invoke(String(PluginInvocationKind.TENANTS.value), id, [], RequestContextUtils.storage.getStore());
    });
  }

  private hookOff(context: PluginContext, registration: IPluginGuestRegistration): void {
    const entry = this.hooks.get(String(registration.handlerId));
    if (!entry) return;
    context.hooks.off(entry.event, entry.handler as any);
    this.hooks.delete(String(registration.handlerId));
  }

  private scheduler(context: PluginContext, registration: IPluginGuestRegistration): void {
    const name = String(registration.name);
    this.schedulerIds.set(name, String(registration.handlerId));
    // The id is read WHEN THE TASK FIRES, like the job worker's: a stand-in that captured it sent a run
    // that fired while the process was being replaced to the old id, which the new process never issued
    // ("guest: unknown handler"). Between the switch and the new process registering, there is none: skip.
    // The store is read then too. `PluginScheduledTenantRun` wraps this stub and runs it once per tenant
    // inside that tenant's context; passing `undefined` threw that away, so an ISOLATED plugin's guest ran
    // untenanted and every db call it made was skipped-and-warned.
    void context.scheduler.register(name, String(registration.schedule), async (data: unknown) => {
      const id = this.schedulerIds.get(name);
      if (id) await this.invoke('scheduler', id, [data], RequestContextUtils.storage.getStore());
    }, (registration.options ?? {}) as any);
  }

  /**
   * The tasks the replaced process registered and the one that replaced it did not: a release that
   * dropped a task. Its row would stay active and fire at nothing, so the caller stops it. Asked once
   * the new process's registrations are applied.
   */
  droppedTasks(): string[] {
    const dropped = this.replacedTasks.filter((name) => !this.schedulerIds.has(name));
    this.replacedTasks = [];
    return dropped;
  }

  /**
   * The queue takes one worker per plugin, so it is registered once — but a restarted process issues its
   * handler under a NEW id, and a stand-in that captured the first id sent every later job to a handler
   * the new process never issued ("guest: unknown handler"). The stand-in reads the current id instead.
   */
  private jobWorker(context: PluginContext, registration: IPluginGuestRegistration): void {
    const first = this.jobWorkerHandlerId === null;
    this.jobWorkerHandlerId = String(registration.handlerId);
    if (!first) return;
    // Same reason as the scheduler's: whatever tenant context the job runs under must reach the guest.
    (context.jobs as any).worker((job: any) => this.invoke('job', String(this.jobWorkerHandlerId), [{ id: job?.id, name: job?.name, data: job?.data }], RequestContextUtils.storage.getStore()), registration.options);
  }

  private mcpTools(context: PluginContext, registration: IPluginGuestRegistration): void {
    const tools = (registration.tools ?? []).map((tool) => {
      const { handlerId, ...definition } = tool;
      return { ...definition, handler: (...args: unknown[]) => this.invoke('mcp-tool', String(handlerId), args, RequestContextUtils.storage.getStore()) };
    });
    context.mcp.registerTools(tools as any);
  }

  private gate(registration: IPluginGuestRegistration): void {
    const id = String(registration.handlerId);
    CoreServices.getInstance().contentResolutionGates.register(String(registration.key), ((...args: unknown[]) =>
      this.invoke('gate', id, args, RequestContextUtils.storage.getStore())) as any);
  }

  private canonicalPath(registration: IPluginGuestRegistration): void {
    const id = String(registration.handlerId);
    CoreServices.getInstance().canonicalPathResolvers.register(String(registration.key), ((...args: unknown[]) =>
      this.invoke('canonical-path', id, args, RequestContextUtils.storage.getStore())) as any);
  }

  private static reviveAccess(access: unknown): AccessLevel | ApiPermissionRequirement | undefined {
    if (!access || typeof access !== 'object') return undefined;
    const shape = access as { level?: string; requirement?: { permission?: string } };
    if (shape.level) return (AccessLevel.fromValue(shape.level) as AccessLevel | undefined) ?? undefined;
    if (shape.requirement?.permission) return new ApiPermissionRequirement(String(shape.requirement.permission));
    return undefined;
  }
}
