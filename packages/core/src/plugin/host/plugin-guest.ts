import fs from 'fs';
import { Module } from 'module';
import path from 'path';
import { RequestContextUtils } from '@core/context/request-context';
import { PluginModuleResolverService } from '@core/plugin/services/installation/plugin-module-resolver-service';
import { PluginChannel } from '@core/plugin/host/plugin-channel';
import { PluginGuestContextFactory } from '@core/plugin/host/plugin-guest-context-factory';
import { PluginGuestCoreBridge } from '@core/plugin/host/plugin-guest-core-bridge';
import { PluginGuestHandlers } from '@core/plugin/host/plugin-guest-handlers';
import { PluginGuestHttp } from '@core/plugin/host/plugin-guest-http';
import { PluginGuestRemote } from '@core/plugin/host/plugin-guest-remote';
import { PluginGuestRehearsal } from '@core/plugin/host/memory/plugin-guest-rehearsal';
import { PluginGuestUse } from '@core/plugin/host/memory/plugin-guest-use';
import { PluginGuestState } from '@core/plugin/host/plugin-guest-state';
import { PluginPublicApiNames } from '@core/plugin/host/plugin-public-api-names';
import { IPluginGuestBoot } from '@core/plugin/host/interfaces/plugin-guest-boot.interface';
import { IPluginInvocation } from '@core/plugin/host/interfaces/plugin-invocation.interface';
import { PluginContext } from '@core/plugin/plugin-context';
import { PluginInvocationKind } from '@core/plugin/host/enums/plugin-invocation-kind.enum';
import { PluginGuestRegistrar } from '@core/plugin/host/registrations/plugin-guest-registrar';
import { PluginGuestRuntimeReporter } from '@core/plugin/host/runtime/plugin-guest-runtime-reporter';
import { PluginHostProtocol } from '@core/plugin/host/protocol/plugin-host-protocol';
import { IPluginProtocolIdentity } from '@core/plugin/host/protocol/interfaces/plugin-protocol-identity.interface';
import { PluginGuestConnections } from '@core/plugin/host/connections/plugin-guest-connections';
import { PluginChannelMessage } from '@core/plugin/host/enums/plugin-channel-message.enum';
import { PluginImportBoundary } from '@core/plugin/plugin-import-boundary';

/**
 * The plugin's process. Loads the plugin exactly as the scanner would in-process, gives it a context
 * made of RPC stand-ins, serves its routes on a Unix socket, and runs whatever the host asks for —
 * always inside the invocation the host named, so every call back carries that invocation's token.
 *
 * Nothing here has secrets: the environment is empty, the only configuration is the `boot` message.
 */
export class PluginGuest {
  private static readonly CALL_TIMEOUT_MS = 60_000;

  private readonly channel: PluginChannel;
  private readonly remote: PluginGuestRemote;
  private readonly handlers = new PluginGuestHandlers();
  private readonly state = new PluginGuestState();
  private readonly registrar: PluginGuestRegistrar;
  private http: PluginGuestHttp | null = null;
  private boot: IPluginGuestBoot | null = null;
  private contract: Record<string, any> = {};
  private context: PluginContext | null = null;
  private contextFactory: PluginGuestContextFactory | null = null;
  private readonly connections: PluginGuestConnections;
  private described: { contractKeys: string[]; publicApiKeys: string[]; manifest: unknown } | null = null;
  /** Its `onEnable` has finished (and no `onDisable` since): only a process that finished starting may be taken over. */
  private enabled = false;
  private noteUse: () => void = () => undefined;

  constructor(transport: ConstructorParameters<typeof PluginChannel>[0]) {
    this.channel = new PluginChannel(transport);
    this.registrar = new PluginGuestRegistrar(this.channel, () => this.connections?.all() ?? []);
    this.remote = new PluginGuestRemote(this.channel, PluginGuest.CALL_TIMEOUT_MS, (handler) => this.handlers.keepStable(handler), (id) => this.handlers.take(id));
    this.channel.serve((type, payload) => this.handle(type, payload, this.channel));
    this.connections = new PluginGuestConnections(this.channel, (channel, type, payload) => this.handle(type, payload, channel), () => this.hello());
  }

  /** Told of every request and call that somebody waits for, before it is served. */
  onUse(listener: () => void): void {
    this.noteUse = listener;
  }

  /** One request through its own routes and back, which no plugin code answers. */
  async rehearse(): Promise<void> {
    if (this.boot) await PluginGuestRehearsal.run(this.boot.socketPath);
  }

  private async handle(type: string, payload: any, channel: PluginChannel): Promise<unknown> {
    switch (type) {
      // Only the api that started this process boots it; an attached one learns what it needs from `hello`.
      case String(PluginChannelMessage.BOOT.value): if (channel !== this.channel) throw new Error('guest: already booted'); return this.start(payload as IPluginGuestBoot);
      case String(PluginChannelMessage.INVOKE.value):
        if (PluginGuestUse.isUse(payload as IPluginInvocation)) this.noteUse();
        return this.invoke(payload as IPluginInvocation, channel);
      // Routes this guest serves arrive on its socket, not through `invoke`, so they carry no
      // envelope. The host pushes the snapshot here instead, and only when it has changed.
      case String(PluginChannelMessage.PEERS.value): { this.state.update(payload as Pick<IPluginInvocation, 'peers' | 'enabledPlugins' | 'tenantId'>); return true; }
      case String(PluginChannelMessage.STOP.value): return this.stop();
      case String(PluginChannelMessage.PING.value): return 'pong';
      case String(PluginChannelMessage.RUNTIME.value): return PluginGuestRuntimeReporter.report(this.registrar);
      default: throw new Error(`guest: unknown message "${type}"`);
    }
  }

  /** Loads the plugin and reports which lifecycle hooks and public-API functions it has. */
  private async start(boot: IPluginGuestBoot): Promise<{ contractKeys: string[]; publicApiKeys: string[]; manifest: unknown; protocol: IPluginProtocolIdentity }> {
    this.boot = boot;
    process.env.FROMCODE_PROJECT_ROOT = boot.projectRoot;
    process.chdir(boot.projectRoot);
    PluginGuest.shareFrameworkModules(boot.projectRoot);
    PluginImportBoundary.guard(boot.pluginDir, boot.projectRoot);
    PluginGuestCoreBridge.install(this.registrar, this.remote, this.handlers, Boolean(boot.manifest.ownerTenantId));

    this.http = new PluginGuestHttp(boot.socketPath, this.remote, boot.socketMode, (connectionId) => this.connections.channel(connectionId), PluginGuestRehearsal.middleware(() => this.noteUse()));
    this.contextFactory = new PluginGuestContextFactory(this.channel, this.registrar, this.remote, this.handlers, this.http, this.state, boot);
    this.context = this.contextFactory.create();

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rawModule = require(path.resolve(boot.entryPath));
    this.contract = PluginModuleResolverService.resolve(rawModule);
    await this.http.listen();

    const contractKeys = ['onInstall', 'onInit', 'onUpdate', 'onEnable', 'onDisable', 'onUninstall'].filter((key) => typeof this.contract[key] === 'function');
    // A plugin's `publicAPI` is often a CLASS of static methods, and static methods are not
    // enumerable — `Object.keys` saw none of them, so every peer's `billing.getCapabilities()` failed
    // with "not callable" while the same call worked in-process. Own property names, functions only.
    const publicApiKeys = PluginGuest.functionNames(this.contract.publicAPI);
    this.described = { contractKeys, publicApiKeys, manifest: this.contract.manifest ?? null };
    if (boot.attachSecret) await this.connections.listen(path.join(path.dirname(boot.socketPath), PluginGuestConnections.CONTROL_SOCKET), boot.socketMode, boot.attachSecret, boot.lingerMs ?? 0);
    return { ...this.described, protocol: PluginHostProtocol.identity() };
  }

  /** The api that started this process is gone: serve another, wait for one, or exit (`PluginGuestConnections.primaryLost`). */
  primaryLost(): void {
    this.connections.primaryLost(this.boot?.lingerMs ?? 0, () => process.exit(0));
  }

  /** What an api that attaches (and did not start this process) needs to take it over. */
  private hello(): Record<string, unknown> {
    return { protocol: PluginHostProtocol.identity(), described: this.described, registrations: this.registrar.snapshot(), pid: process.pid, enabled: this.enabled };
  }

  private static readonly NOT_METHODS = new Set(['length', 'name', 'prototype', 'caller', 'arguments']);

  /**
   * Function-valued own properties of an object OR class (static methods included). A public-API proxy
   * of an isolated plugin lists its methods itself (`PluginPublicApiNames.KEY`): every name it
   * lists is a function, so the answer is the same and costs one read instead of one per name.
   */
  static functionNames(api: unknown): string[] {
    if (!api || (typeof api !== 'object' && typeof api !== 'function')) return [];
    const listed = (api as Record<symbol, unknown>)[PluginPublicApiNames.KEY];
    if (Array.isArray(listed)) return listed.filter((key) => typeof key === 'string' && !PluginGuest.NOT_METHODS.has(key));
    return Object.getOwnPropertyNames(api)
      .filter((key) => !PluginGuest.NOT_METHODS.has(key))
      .filter((key) => typeof (api as Record<string, unknown>)[key] === 'function');
  }

  private async invoke(invocation: IPluginInvocation, channel: PluginChannel): Promise<unknown> {
    if (!this.context) throw new Error('guest: invoked before boot');
    this.state.update(invocation);
    // The result crosses as data too: a provider factory's instance with methods, a callback's return —
    // functions in it become handles, exactly as in arguments.
    return PluginGuestRemote.invocation.run({ token: invocation.token, tenantId: invocation.tenantId, revision: invocation.revision, cacheMaxAgeMs: invocation.cacheMaxAgeMs, channel }, () =>
      RequestContextUtils.storage.run({ locale: invocation.locale, tenantId: invocation.tenantId ?? undefined, siteLocale: invocation.siteLocale || undefined }, async () => this.remote.portableResult(await this.run(invocation))));
  }

  private async run(invocation: IPluginInvocation): Promise<unknown> {
    const context = this.context as PluginContext;
    // The contract mirror: filled at the first lifecycle call and refreshed at the first request.
    await PluginGuestCoreBridge.primeFor(invocation.kind, this.remote);
    if (invocation.kind === String(PluginInvocationKind.LIFECYCLE.value)) {
      const hook = this.contract[String(invocation.name)];
      if (typeof hook !== 'function') { if (invocation.name === 'onEnable') this.enabled = true; return undefined; }
      const result = await hook(context, ...(invocation.args ?? []));
      if (invocation.name === 'onEnable') this.enabled = true;
      if (invocation.name === 'onDisable') this.enabled = false;
      // A plugin registers its translations from synchronous on-init code, which returns long before
      // the fire-and-forget forward to the host lands. Waiting here means the RPC response the host
      // is awaiting — and with it, the plugin being reported active — carries that guarantee instead
      // of racing the first request against an i18n map that is still empty.
      await this.contextFactory?.locals?.flush();
      return result;
    }
    if (invocation.kind === String(PluginInvocationKind.PUBLIC_API.value)) {
      const fn = this.contract.publicAPI?.[String(invocation.name)];
      if (typeof fn !== 'function') throw new Error(`guest: no public API function "${invocation.name}"`);
      return fn(...(invocation.args ?? []));
    }
    const handler = this.handlers.take(String(invocation.handlerId));
    if (!handler) throw new Error(`guest: unknown handler ${invocation.handlerId}`);
    return handler(...(invocation.args ?? []));
  }

  /**
   * The same resolution the scanner gives in-process plugins: a plugin's `require('@fromcode119/sdk')`
   * resolves through the platform's `node_modules`, whatever directory the plugin lives in.
   */
  private static shareFrameworkModules(projectRoot: string): void {
    const projectNodeModules = path.resolve(projectRoot, 'node_modules');
    if (!fs.existsSync(projectNodeModules)) return;
    const existing = String(process.env.NODE_PATH || '').split(path.delimiter).map((entry) => entry.trim()).filter(Boolean);
    if (!existing.includes(projectNodeModules)) {
      process.env.NODE_PATH = [projectNodeModules, ...existing].join(path.delimiter);
      (Module as any)._initPaths();
    }
  }

  private async stop(): Promise<void> {
    this.connections.close();
    await this.http?.close();
    setTimeout(() => process.exit(0), 50);
  }
}
