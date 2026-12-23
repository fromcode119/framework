import { PluginIsolationSettings } from '@core/plugin/host/plugin-isolation-settings';
import { IPluginGuestRegistration } from '@core/plugin/host/interfaces/plugin-guest-registration.interface';
import { IPluginRemoteCall } from '@core/plugin/host/interfaces/plugin-remote-call.interface';
import { IRequestStore } from '@core/context/interfaces/request-store.interface';
import { PluginHostState } from '@core/plugin/host/plugin-host-state';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { PluginInvocationKind } from '@core/plugin/host/enums/plugin-invocation-kind.enum';
import { LogLevel } from '@core/enums/log-level.enum';
import { GuestProcessLaunchers } from '@core/process/guest-process-launchers';
import { PluginHostRuntimeReader } from '@core/plugin/host/runtime/plugin-host-runtime-reader';
import { IPluginHostRuntime } from '@core/plugin/host/runtime/interfaces/plugin-host-runtime.interface';
import { PluginGuestRegistrationKind } from '@core/plugin/host/enums/plugin-guest-registration-kind.enum';
import { PluginGuestRegistrar } from '@core/plugin/host/registrations/plugin-guest-registrar';
import { PluginSiteDataContext } from '@core/plugin/tenant/plugin-site-data-context';
import { PluginSiteDataReplay } from '@core/plugin/tenant/plugin-site-data-replay';
import { PluginGuestGeneration } from '@core/plugin/host/generations/plugin-guest-generation';
import { PluginHostPeerSnapshot } from '@core/plugin/host/plugin-host-peer-snapshot';
import { PluginChannelMessage } from '@core/plugin/host/enums/plugin-channel-message.enum';
import { PluginOwners } from '@core/plugin/tenant/plugin-owners';
import { PluginHostCollectionPrune } from '@core/plugin/host/plugin-host-collection-prune';
import { PluginHostSwapQueue } from '@core/plugin/host/generations/plugin-host-swap-queue';

/**
 * What the guest asks of the HOST, and what happens when the guest dies.
 * Every request a plugin makes back — a peer call, a notification, "which plugins are enabled" — is
 * answered here, under the token of the invocation that caused it, so a guest can never act outside
 * the tenant it was called for.
 * Death is normal: a plugin can throw, leak or be killed by the OS, so it is restarted with backoff.
 * Only up to MAX_RESTARTS, though — a plugin that cannot survive three boots is broken, and a restart
 * loop burns the box while hiding the reason. Past that it is disabled WITH the reason.
 * The base of `PluginHost`, which owns construction, start/stop and the stub surface.
 */
export abstract class PluginHostGuestBridge extends PluginHostState {
  protected async serve(type: string, payload: any, generation?: PluginGuestGeneration): Promise<unknown> {
    if (type === String(PluginChannelMessage.CALL.value)) {
      if (!this.context) throw new Error(`plugin "${this.slug}" called the host before it had a context`);
      return this.dispatcher.dispatch(this.context, payload as IPluginRemoteCall, (generation ?? this.generation)?.described?.protocol);
    }
    if (type === String(PluginChannelMessage.REGISTER.value)) {
      if (!this.context) throw new Error(`plugin "${this.slug}" registered before it had a context`);
      // A per-site replay of `onInit` (judged by the invocation that SENT it: PluginInvocationTokens.isSiteDataPass)
      // has its registrations suppressed and SAID so; a per-site run (`tenants.forEach`) is work, and still runs.
      const registration = payload as IPluginGuestRegistration;
      const replacing = generation !== undefined && generation !== this.generation;
      const siteDataPass = this.tokens.isSiteDataPass(registration.token) ?? (!replacing && PluginSiteDataContext.isSiteDataPass(this.context));
      if (siteDataPass && registration.kind !== PluginGuestRegistrationKind.TENANTS_FOR_EACH.value) return PluginGuestRegistrar.SUPPRESSED;
      // A REPLACEMENT that is still initialising: its standing registrations wait for the switch, so the
      // serving process's stand-ins stay in place until then; its per-site runs are work and run now, in it.
      if (replacing && registration.kind !== PluginGuestRegistrationKind.TENANTS_FOR_EACH.value) {
        generation.held.push(registration);
        return true;
      }
      // Registrations are normally fire-and-forget, but one of them ANSWERS: `tenants.forEach` runs
      // the guest's work once per site and reports how many it ran for. Returning what `apply` gave
      // back is what lets the guest await its own count instead of a bare `true`.
      const invoke = replacing ? (kind: string, handlerId: string, args: unknown[], store: IRequestStore | undefined) => this.invoke({ kind, handlerId, args }, store, generation.channel) : undefined;
      const answer = await this.registrations.apply(PluginSiteDataContext.own(this.context), registration, invoke);
      return answer === undefined ? true : answer;
    }
    throw new Error(`host: unknown message "${type}"`);
  }

  protected notified(type: string, payload: any): void {
    if (type !== String(PluginChannelMessage.LOG.value) || !this.context) return;
    // The guest names a level; `LogLevel` owns that list. Its `.value` is the LABEL (`INFO`), and the
    // logger's method is the lower-case form of it — INFO when the guest says nothing usable, which is
    // what this did before and is the level a plugin's own `console.log` should land at.
    const level = LogLevel.find(payload?.level) ?? LogLevel.INFO;
    const target = (this.context.logger as any)[String(level.value).toLowerCase()] ?? this.context.logger.info;
    target.call(this.context.logger, String(payload?.msg ?? ''), ...(Array.isArray(payload?.meta) ? payload.meta : []));
  }

  /** The peers this plugin may call right now — see `PluginHostPeerSnapshot`. */
  protected peers(store: IRequestStore | undefined): Record<string, string[]> {
    // A SITE's own plugin is offered no peers — the same answer its context's resolver gives.
    if (PluginOwners.ownerOf(this.slug)) return {};
    return PluginHostPeerSnapshot.build(this.manager, store, this.logger);
  }

  protected enabledPlugins(store: IRequestStore | undefined): string[] {
    const tenantId = String(store?.tenantId ?? '').trim();
    const active = [...this.manager.plugins.values()].filter((p) => PluginState.resolve(p.state) === PluginState.ACTIVE).map((p) => p.manifest.slug);
    if (!tenantId) return active;
    const enabled = PluginTenantAccess.enabledSlugsFor(tenantId);
    return active.filter((slug) => enabled.has(slug));
  }

  /** This plugin's process for the admin: where it runs, as whom, its limits, and what it reports. */
  runtime(): Promise<IPluginHostRuntime> {
    const uid = GuestProcessLaunchers.current(this.pool).isolatesIdentity && this.identity ? Number(this.identity.uid) : null;
    return PluginHostRuntimeReader.read({ slug: this.slug, pool: this.pool, running: Boolean(this.guest), pid: this.guest?.pid ?? null, uid, limits: this.limits, recentRestarts: Number(this.restarts) || 0 }, this.channel);
  }

  protected exited(code: number | null, signal: string | null, stoppedFor?: string | null): void {
    this.channel?.close(new Error(`plugin "${this.slug}" process exited (${signal ?? code})`));
    this.channel = null;
    this.guest = null;
    this.generation = null;
    this.describeResult = null; this.sentPeerSignatures = new Map();
    // Mid-replacement the tokens in the map also belong to the process taking over; they must live.
    if (!this.restarting) this.tokens.revokeAll();
    if (this.stopping || this.restarting) return;
    void this.restart(stoppedFor ? `stopped because this plugin ${stoppedFor}` : `process exited (${signal ?? code})`);
  }

  /**
   * The plugin's files were replaced on disk (an update): a fresh process loads the new code, and the
   * old registrations are re-pointed at it as after a crash — no api restart, no lost routes. A guest that is not running (inactive plugin) has nothing to replace; its next `onEnable` loads the
   * new code anyway. Not counted against the restart budget: this is the operator's doing.
   */
  async reload(manifest: Record<string, unknown>): Promise<void> {
    this.manifest = manifest;
    this.limits = this.settings.forPlugin(manifest.sandbox, Boolean(PluginOwners.ownerOf(this.slug)));
    if (!this.guest && !this.channel) return;
    return PluginHostSwapQueue.run(this, async () => {
      if (!this.guest && !this.channel) return;
      this.logger.info('plugin files replaced; starting a fresh process with the new code');
      this.restarting = true;
      try { await this.relaunch(); } catch (error) {
        this.replaced(); // FIRST: the old process may have died too; stopping a live one starts the crash restart.
        this.abandonOldCode(error);
        throw error;
      }
      this.replaced();
    });
  }

  /** A replacement is over. A process that died while it was taking over was not restarted then, so it is now. */
  protected replaced(): void {
    this.restarting = false;
    if (!this.guest && !this.stopping) void this.restart('process exited while it was taking over');
  }

  /** The new code did not start: stop the process still running the old code, so the plugin restarts on the new files (or is disabled with the reason). */
  private abandonOldCode(error: unknown): void {
    const old = this.guest; if (!old) return;
    const reason = error instanceof Error ? error.message : String(error);
    this.logger.error(`the new code did not start (${reason}); stopping process ${old.pid}, which still runs the old code`);
    this.exited(null, 'SIGKILL', `could not start its updated code (${reason})`);
    old.kill('SIGKILL');
  }

  /**
   * The platform's isolation limits were saved. A new deadline governs the next call; a new heap ceiling
   * is a node flag fixed at start, so a running guest whose ceiling changed is replaced as an update
   * replaces it. A manifest's own `sandbox` limits still win.
   */
  async applySettings(settings: PluginIsolationSettings): Promise<void> {
    const siteOwned = Boolean(PluginOwners.ownerOf(this.slug));
    const previous = this.settings;
    this.settings = settings;
    const next = settings.forPlugin(this.manifest.sandbox, siteOwned);
    const heapChanged = next.memoryMb !== this.limits.memoryMb;
    // A site's plugin is also held to its share of the machine, which its launcher enforces from the start.
    const shareChanged = siteOwned && JSON.stringify(previous.siteResourceLimits()) !== JSON.stringify(settings.siteResourceLimits());
    this.limits = next;
    if ((!heapChanged && !shareChanged) || (!this.guest && !this.channel)) return;
    await PluginHostSwapQueue.run(this, async () => {
      if (!this.guest && !this.channel) return;
      this.logger.info(`isolation limits changed; starting a fresh process with a ${next.memoryMb} MB heap`);
      this.restarting = true;
      try { await this.relaunch(); } finally { this.replaced(); }
    });
  }

  /**
   * Replaces this plugin's process WITHOUT a gap: the next process runs `onInit`/`onEnable` BESIDE the
   * current one, then takes over in one step while the replaced one drains (up to its deadline). If the
   * next one fails it is retired and the error thrown; `reload` then stops the old one too.
   * `drain: false` retires the replaced process at once — one past its deadline.
   */
  protected async relaunch(options: { drain: boolean } = { drain: true }): Promise<void> {
    // The plugin's OWN context, never the per-site view a data pass running right now has bound: that view
    // ignores every registration, so the new process's were lost and its collections pruned as retired.
    if (this.context) this.context = PluginSiteDataContext.own(this.context);
    const context = this.context;
    const previous = this.generation && !this.generation.channel.isClosed ? this.generation : null;
    this.refuseWhenStopped(); // it may have waited its turn, and been stopped meanwhile
    const next = await this.launchGeneration();
    // Held for approval: approving runs `onInit` (deferred registration). Run here too, it ran twice in one
    // process — hooks doubled, and an api taking the process over replayed both and failed on the second.
    const plugin = this.manager.plugins.get(this.slug);
    const deferred = Boolean(plugin?.registrationDeferred);
    try {
      if (this.context && !deferred) {
        await this.invoke({ kind: String(PluginInvocationKind.LIFECYCLE.value), name: 'onInit' }, undefined, next.channel);
        if (this.wasEnabled) await this.invoke({ kind: String(PluginInvocationKind.LIFECYCLE.value), name: 'onEnable' }, undefined, next.channel);
      }
      this.refuseWhenStopped();
    } catch (error) {
      await next.retire();
      throw error;
    }
    // The switch, in ONE synchronous step, so nothing is dispatched to a half-switched plugin: the replaced
    // process's stand-ins go, the next one serves, and what it registered while initialising is applied.
    // Its middleware and its scheduled tasks too: one the new process no longer registers (an update that
    // removed it) stayed, pointing at a handler the new process does not have — on every request, every run.
    if (context) { this.registrations.resetForRestart(context); this.manager.middlewares.unregisterByPlugin(this.slug); }
    this.adopt(next);
    if (context) {
      PluginHostCollectionPrune.applyAll(this.manager, this.slug, this.logger, next.held.splice(0), (registration) => this.registrations.apply(context, registration));
      for (const name of this.registrations.droppedTasks()) await this.manager.scheduler.unregister(`${this.slug}:${name}`);
      // A fresh process has an EMPTY memory: what its PEERS registered into it is gone. Say `plugins:ready`
      // again (the event peers re-register on at boot), naming this plugin, so they register once more.
      const active = [...this.manager.plugins.values()].filter((p) => PluginState.resolve(p.state) === PluginState.ACTIVE).map((p) => p.manifest.slug);
      this.manager.hooks.emit(PluginHostState.PLUGINS_READY_EVENT, { plugins: active, restarted: this.slug });
    }
    if (previous) void previous.retireAfter(options.drain ? this.limits.timeoutMs : 0, (socketPath) => this.proxy.inFlight(socketPath), this.logger);
    // `onInit` ran with no site bound, so it only REGISTERED; its per-site DATA work runs now, once per site, as
    // at boot. The replay binds a per-site view of the context while it runs; the plugin's own comes back after.
    if (plugin && context && !deferred) await PluginSiteDataReplay.run(plugin, context, this.manager.db, this.logger);
    if (context) this.context = context;
  }

  /** A plugin stopped (disabled, deleted) while its replacement was on the way must not come back. */
  private refuseWhenStopped(): void { if (this.stopping) throw new Error(`plugin "${this.slug}" was stopped; its process is not replaced`); }

  /** Makes `generation` the process that serves: routes, messages, and the restart budget's clock. */
  protected adopt(generation: PluginGuestGeneration): void {
    this.generation = generation;
    this.guest = generation.guest;
    this.channel = generation.channel;
    this.socketPath = generation.socketPath;
    this.proxy.retarget(this.socketPath);
    this.describeResult = generation.described;
    this.sentPeerSignatures = new Map();
      // Up a minute earns the restart budget back: three failures a week apart is not a broken plugin.
    if (this.healthyTimer) clearTimeout(this.healthyTimer);
    this.healthyTimer = setTimeout(() => { this.restarts = 0; }, PluginHostState.HEALTHY_AFTER_MS);
    this.healthyTimer.unref();
  }

  /** Kill (if alive), then bring the guest back and re-run its init; after MAX_RESTARTS, disable with the reason. */
  protected async restart(reason: string): Promise<void> {
    if (this.stopping || this.restarting) return;
    this.restarting = true;
    const unavailable = GuestProcessLaunchers.unavailableReason(this.pool);
    if (unavailable) {
      // Nowhere to start it: the extension-host is out of reach, and its return — not this plugin —
      // decides when. Not counted against the budget, or one container restart would fail every plugin.
      this.logger.warn(`${reason}; ${unavailable} — restarting when it is back.`);
      await GuestProcessLaunchers.whenAvailable(this.pool);
      if (this.stopping) { this.restarting = false; return; }
    } else {
      this.restarts += 1;
      if (this.restarts > PluginHostState.MAX_RESTARTS) {
        this.logger.error(`${reason}; restarted ${PluginHostState.MAX_RESTARTS} times already — disabling.`);
        this.restarting = false;
        await this.manager.disableWithError(this.slug, `Isolated plugin process failed repeatedly: ${reason}`);
        return;
      }
      const delayMs = 1000 * 2 ** (this.restarts - 1);
      this.logger.warn(`${reason}; restarting in ${delayMs} ms (attempt ${this.restarts}/${PluginHostState.MAX_RESTARTS}).`);
      // A process still ALIVE here overran its deadline: it keeps serving until the replacement takes over (`drain: false`).
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    try {
      await PluginHostSwapQueue.run(this, async () => {
        if (this.stopping) { this.restarting = false; return; }
        this.restarting = true;
        await this.relaunch({ drain: false });
        this.logger.info('guest restarted and re-initialised');
        this.replaced();
      });
    } catch (error) {
      this.logger.error(`restart failed: ${error instanceof Error ? error.message : String(error)}`);
      this.restarting = false;
      void this.restart('restart failed');
    }
  }

  /**
   * A guest learns which peers it may call from an invocation's envelope. An HTTP request goes straight
   * to the guest's socket, so routes were answered against the BOOT snapshot — which missed every sibling
   * still loading (a courier's city search answered an empty list for the life of the process).
   *
   * The snapshot is therefore refreshed before each forwarded request. Peers are tenant-dependent and
   * a guest holds exactly one snapshot, so the comparison is against what was last SENT rather than
   * against any single tenant's view: when it already matches, nothing crosses and the request costs
   * what it did before.
   */
  protected async syncPeers(store: IRequestStore | undefined): Promise<void> {
    if (!this.channel || this.channel.isClosed) return;
    const peers = this.peers(store);
    const enabledPlugins = this.enabledPlugins(store);
    const signature = PluginHostPeerSnapshot.signature(peers, enabledPlugins);
    // Per SITE: one site's snapshot sent over another's made the guest answer a concurrent request of
    // the first site with the second's peers ("Missing required dependency" on a site that has it).
    const tenantId = String(store?.tenantId ?? '').trim() || null;
    if (signature === this.sentPeerSignatures.get(tenantId ?? '')) return;
    await this.channel.request(String(PluginChannelMessage.PEERS.value), { peers, enabledPlugins, tenantId }, this.limits.timeoutMs);
    this.sentPeerSignatures.set(tenantId ?? '', signature);
  }

  /** Records what an invocation envelope already told the guest for its site, so `syncPeers` does not repeat it. */
  protected rememberPeerSignature(peers: Record<string, string[]>, enabledPlugins: string[], tenantId: string | null): void {
    this.sentPeerSignatures.set(tenantId ?? '', PluginHostPeerSnapshot.signature(peers, enabledPlugins));
  }
}
