import { StepType } from '@ai/api/forge/enums/step-type.enum';
import { Request, Response } from 'express';
import { AuthManager } from '@fromcode119/auth';
import { PluginManager, ThemeManager } from '@fromcode119/core';

import { IRestController } from '@ai/api/interfaces/rest-controller.interface';
import { ISitePageAccess } from '@ai/api/interfaces/site-page-access.interface';
import { AssistantPageHandler } from '@ai/api/helpers/assistant-page-handler';
import { ISystemSettingsAccess } from '@ai/api/interfaces/system-settings-access.interface';
import { IDatabaseManager } from '@fromcode119/database';
import { AssistantManagementToolsService } from '@ai/api/forge/management-tools-service';
import { AssistantSessionStore } from '@ai/api/forge/session-store';
import { AssistantCatalogService } from '@ai/api/forge/catalog-service';
import { PluginAssistantDiscoveryService } from '@ai/api/forge/plugin-assistant-discovery-service';
import { McpToolRegistry } from '@fromcode119/mcp';
import { ExtensionToolsService } from '@ai/api/forge/extension-tools-service';
import { AssistantRuntimeFactoryService } from '@ai/api/forge/runtime-factory-service';
import { AssistantRequestPayloadService } from '@ai/api/forge/request-payload-service';
import { EnhancedContextManager } from '@ai/api/forge/enhanced-context-manager';
import { ReasoningChainTracker } from '@ai/api/forge/reasoning-chain-tracker';
import { IntelligentToolSelector } from '@ai/api/forge/intelligent-tool-selector';
import { AssistantChatHandler } from '@ai/api/helpers/assistant-chat-handler';
import { AssistantChangeHandler } from '@ai/api/helpers/assistant-change-handler';
import { SessionContinueHandler } from '@ai/api/helpers/session-continue-handler';
import { ExecuteActionsHandler } from '@ai/api/helpers/execute-actions-handler';
import { SessionManagementHandlers } from '@ai/api/helpers/session-management-handlers';
import { IControllerDeps } from '@ai/api/helpers/interfaces/controller-deps.interface';
import { CheckpointReason } from '@ai/admin-assistant-runtime/enums/checkpoint-reason.enum';
import { RuntimeStage } from '@ai/admin-assistant-runtime/runtime/enums/runtime-stage.enum';
import { CoercionUtils } from '@fromcode119/core';

export class AssistantController {
  private static readonly ASSISTANT_PROMPT_BASIC_KEY = 'assistant.prompt.basic';
  private static readonly ASSISTANT_PROMPT_ADVANCED_KEY = 'assistant.prompt.advanced';
  private static readonly ASSISTANT_SESSION_KEY_PREFIX = 'assistant.session.';
  private static readonly ASSISTANT_SESSION_GROUP = 'assistant-session';

  private db: IDatabaseManager;
  readonly managementTools: AssistantManagementToolsService;
  private sessions: AssistantSessionStore;
  private catalog: AssistantCatalogService;
  private pluginAssistantDiscovery: PluginAssistantDiscoveryService;
  readonly runtimeFactory: AssistantRuntimeFactoryService;
  private payloadService: AssistantRequestPayloadService;
  private toolSelector: IntelligentToolSelector;
  private activeSessions: Map<string, { context: EnhancedContextManager; reasoning: ReasoningChainTracker }> = new Map();

  constructor(private manager: PluginManager, private themeManager: ThemeManager, private restController: IRestController, private auth: AuthManager, settings: ISystemSettingsAccess, private pages: ISitePageAccess, mcp?: McpToolRegistry) {
    this.db = (manager as any).db;
    this.managementTools = new AssistantManagementToolsService(manager, themeManager);
    this.sessions = new AssistantSessionStore(this.db, AssistantController.ASSISTANT_SESSION_KEY_PREFIX, AssistantController.ASSISTANT_SESSION_GROUP);
    this.catalog = new AssistantCatalogService(manager, themeManager, restController, (value) => this.managementTools.normalizeSearchText(value));
    this.pluginAssistantDiscovery = new PluginAssistantDiscoveryService(manager, this.catalog);
    this.runtimeFactory = new AssistantRuntimeFactoryService(manager, themeManager, restController, this.db, this.managementTools, this.catalog, this.pluginAssistantDiscovery, { basic: AssistantController.ASSISTANT_PROMPT_BASIC_KEY, advanced: AssistantController.ASSISTANT_PROMPT_ADVANCED_KEY }, auth, settings, new ExtensionToolsService(manager, mcp));
    this.payloadService = new AssistantRequestPayloadService((input) => this.sessions.normalizeHistory(input));
    this.toolSelector = new IntelligentToolSelector(this.managementTools.buildTools() as any);
  }

  private getSessionTrackers(sessionId: string) {
    if (!this.activeSessions.has(sessionId)) {
      this.activeSessions.set(sessionId, { context: new EnhancedContextManager(8000, 2000), reasoning: new ReasoningChainTracker() });
    }
    return this.activeSessions.get(sessionId)!;
  }

  private async restoreSessionContext(sessionId: string, session: any) {
    const trackers = this.getSessionTrackers(sessionId);
    const history = this.sessions.normalizeHistory(session?.history || []);
    for (const entry of history) {
      const importance = trackers.context.scoreImportance(entry.role.value, entry.content);
      trackers.context.addFrame(entry.role, entry.content, importance, { taskId: sessionId });
    }
    return trackers.context;
  }

  private recordReasoningStep(sessionId: string | undefined, thinking: string, input: Record<string, any>, output: Record<string, any>, confidence: number = 0.5) {
    if (!sessionId) return;
    const trackers = this.getSessionTrackers(sessionId);
    trackers.reasoning.recordStep(StepType.DECISION, thinking, input, output, confidence);
  }

  private getReasoningReport(sessionId: string | undefined): string | null {
    if (!sessionId) return null;
    const trackers = this.activeSessions.get(sessionId);
    return trackers ? trackers.reasoning.generateReasoningReport() : null;
  }

  private setAssistantDeprecationHeaders(res: Response, replacementPath: string): void {
    const replacement = String(replacementPath || '').trim();
    res.setHeader('Deprecation', 'true');
    res.setHeader('Sunset', 'Fri, 31 Jul 2026 23:59:59 GMT');
    if (replacement) {
      res.setHeader('X-Fromcode-Deprecated', 'true');
      res.setHeader('X-Fromcode-Deprecated-Message', `Deprecated assistant contract. Use ${replacement}.`);
      res.setHeader('Link', `<${replacement}>; rel="successor-version"`);
    }
  }

  private async emitAssistantTelemetry(event: string, payload: Record<string, any>): Promise<void> {
    const body = { event: String(event || '').trim() || 'unknown', timestamp: Date.now(), ...payload };
    try { await this.manager.hooks.call('assistant:telemetry', body); } catch { /* Optional hook */ }
    try { if (typeof (this.manager as any).emit === 'function') (this.manager as any).emit('assistant:telemetry', body); } catch { /* Optional emitter */ }
  }

  private async getStoredAiProviderConfig(providerKey: string): Promise<Record<string, any>> {
    const integration = await this.manager.integrations.getConfig('ai').catch(() => null as any);
    if (!integration) return {};
    const key = String(providerKey || '').trim().toLowerCase();
    const storedProviders = Array.isArray((integration as any).storedProviders) ? (integration as any).storedProviders : [];
    const providerEntry = storedProviders.find((entry: any) => String(entry?.providerKey || '').trim().toLowerCase() === key && entry?.enabled !== false);
    if (providerEntry?.config && typeof providerEntry.config === 'object') return providerEntry.config;
    const activeProvider = String((integration as any)?.active?.provider || '').trim().toLowerCase();
    if (activeProvider === key && (integration as any)?.active?.config) return (integration as any).active.config;
    return {};
  }

  private normalizeAssistantCheckpoint(input: any) {
    if (!input || typeof input !== 'object') return undefined;
    const resumePrompt = String((input as any)?.resumePrompt || '').trim();
    const rawReason = String((input as any)?.reason || '').trim().toLowerCase();
    // Hydrate at this wire boundary instead of re-listing the members: the interface declares
    // `reason: CheckpointReason` / `stage: RuntimeStage`, so returning a raw string `as any` made the
    // type a lie and forced every consumer to compare raw strings. `fromValue` is undefined for an
    // unknown value — the same outcome the hand-listed `.includes()` produced, minus the drift.
    const reason = CheckpointReason.fromValue(rawReason);
    if (!resumePrompt || !reason) return undefined;
    const planningPassesUsedRaw = Number((input as any)?.planningPassesUsed);
    const planningPassesUsed = Number.isFinite(planningPassesUsedRaw) ? Math.max(0, planningPassesUsedRaw) : undefined;
    const rawStage = String((input as any)?.stage || '').trim().toLowerCase();
    const stage = RuntimeStage.fromValue(rawStage);
    const listingMemoryRaw = (input as any)?.memory?.listing;
    const factualMemoryRaw = (input as any)?.memory?.factual;
    const listingCollectionSlug = String(listingMemoryRaw?.collectionSlug || '').trim();
    const listingMemory = listingCollectionSlug ? { collectionSlug: listingCollectionSlug, lastSelectedRowIndex: Number.isFinite(Number(listingMemoryRaw?.lastSelectedRowIndex)) ? Math.max(0, Number(listingMemoryRaw.lastSelectedRowIndex)) : undefined, lastSelectedRecordId: String(listingMemoryRaw?.lastSelectedRecordId || '').trim() || undefined, lastSelectedField: String(listingMemoryRaw?.lastSelectedField || '').trim() || undefined } : undefined;
    const factualTool = String(factualMemoryRaw?.tool || '').trim();
    const factualInput = factualMemoryRaw?.input && typeof factualMemoryRaw.input === 'object'
      ? { ...factualMemoryRaw.input }
      : undefined;
    const factualMetrics = Array.isArray(factualMemoryRaw?.metrics)
      ? factualMemoryRaw.metrics
          .filter((entry: any) => entry && typeof entry === 'object')
          .map((entry: any) => ({
            path: String(entry?.path || '').trim(),
            value: entry?.value,
          }))
          .filter((entry: { path: string; value: unknown }) =>
            !!entry.path && ['string', 'number', 'boolean'].includes(typeof entry.value),
          )
          .slice(0, 24)
      : undefined;
    const factualMemory = factualTool
      ? {
          tool: factualTool,
          input: factualInput,
          rangeLabel: String(factualMemoryRaw?.rangeLabel || '').trim() || undefined,
          rangeFrom: String(factualMemoryRaw?.rangeFrom || '').trim() || undefined,
          rangeTo: String(factualMemoryRaw?.rangeTo || '').trim() || undefined,
          currency: String(factualMemoryRaw?.currency || '').trim() || undefined,
          primaryMetricPath: String(factualMemoryRaw?.primaryMetricPath || '').trim() || undefined,
          metrics: factualMetrics,
        }
      : undefined;
    const memory = listingMemory || factualMemory
      ? {
          ...(listingMemory ? { listing: listingMemory } : {}),
          ...(factualMemory ? { factual: factualMemory } : {}),
        }
      : undefined;
    return { resumePrompt, reason, stage, planningPassesUsed, memory };
  }

  /**
   * A request picks the model and nothing else. It could name its own address too, and the saved key was
   * then sent there: anyone who may ask a question could have read the key off a server of their own.
   */
  private static withModel(stored: Record<string, any>, requested: Record<string, any>): Record<string, any> {
    const model = CoercionUtils.toString(requested.model);
    return model ? { ...stored, model } : stored;
  }

  private async resolveAssistantClientFromRequest(req: Request): Promise<{ client: any; provider: string }> {
    const requestedProvider = CoercionUtils.toKey(req.body?.provider);
    const requestConfig = req.body?.config && typeof req.body.config === 'object' ? req.body.config : {};
    if (requestedProvider) {
      try {
        const storedConfig = await this.getStoredAiProviderConfig(requestedProvider);
        const resolved = await (this.manager.integrations as any).instantiateWithConfig('ai', requestedProvider, AssistantController.withModel(storedConfig, requestConfig));
        if (resolved?.instance && typeof resolved.instance.chat === 'function') return { client: resolved.instance, provider: requestedProvider };
        throw new Error(`Provider "${requestedProvider}" did not return a valid chat client.`);
      } catch { throw new Error(`Unable to initialize requested provider "${requestedProvider}". Check provider config and try again.`); }
    }
    const fallbackClient = await this.manager.integrations.get<any>('ai', true).catch(() => null);
    const fallbackConfig = await this.manager.integrations.getConfig('ai').catch(() => null as any);
    const fallbackProvider = String(fallbackConfig?.active?.provider || requestedProvider || 'openai').trim().toLowerCase();
    return { client: fallbackClient, provider: fallbackProvider };
  }

  private depsFor(req: Request): IControllerDeps {
    return {
      db: this.db, manager: this.manager, themeManager: this.themeManager,
      sessions: this.sessions.ownedBy((req as any).user?.id, () => this.auth.holdsPermission(req, ['system:manage'])), catalog: this.catalog, runtimeFactory: this.runtimeFactory,
      payloadService: this.payloadService, managementTools: this.managementTools,
      toolSelector: this.toolSelector,
      activeSessions: this.activeSessions,
      getSessionTrackers: (id) => this.getSessionTrackers(id),
      recordReasoningStep: (id, t, i, o, c) => this.recordReasoningStep(id, t, i, o, c),
      getReasoningReport: (id) => this.getReasoningReport(id),
      emitAssistantTelemetry: (e, p) => this.emitAssistantTelemetry(e, p),
      getStoredAiProviderConfig: (k) => this.getStoredAiProviderConfig(k),
      normalizeAssistantCheckpoint: (i) => this.normalizeAssistantCheckpoint(i),
      restoreSessionContext: (id, s) => this.restoreSessionContext(id, s),
      resolveAssistantClientFromRequest: (r) => this.resolveAssistantClientFromRequest(r),
      holdsPermission: (r, permission) => this.auth.holdsPermission(r, [permission]),
      createAssistantRuntime: (r, a) => this.runtimeFactory.createAssistantRuntime(r, a),
      setAssistantDeprecationHeaders: (r, p) => this.setAssistantDeprecationHeaders(r, p),
    };
  }

  async assistantChat(req: Request, res: Response) {
    return AssistantChatHandler.handle(req, res, this.depsFor(req));
  }

  async decideAssistantChange(req: Request, res: Response) {
    return AssistantChangeHandler.handle(req, res, this.depsFor(req));
  }

  async assistantPage(req: Request, res: Response) {
    return AssistantPageHandler.handle(req, res, this.depsFor(req), this.pages);
  }

  async executeAssistantActions(req: Request, res: Response) {
    return ExecuteActionsHandler.handle(req, res, this.depsFor(req));
  }

  async assistantTools(req: Request, res: Response) {
    try {
      const runtime = this.runtimeFactory.createAssistantRuntime(req);
      const runtimeToolsRaw = await runtime.listTools(true);
      const frameworkToolsRaw = this.managementTools.buildTools();
      const normalize = (raw: any[]) => (Array.isArray(raw) ? raw : []).map((entry: any) => ({
        tool: String(entry?.tool || '').trim(),
        description: entry?.description ? String(entry.description) : undefined,
        readOnly: entry?.readOnly === true,
        metadata: entry?.metadata && typeof entry.metadata === 'object'
          ? { ...(entry.metadata as Record<string, unknown>) }
          : undefined,
      })).filter((entry) => !!entry.tool);
      const mergedByTool = new Map<string, { tool: string; description?: string; readOnly: boolean; metadata?: Record<string, unknown> }>();
      for (const entry of normalize(runtimeToolsRaw)) mergedByTool.set(entry.tool, entry);
      for (const entry of normalize(frameworkToolsRaw)) { if (!mergedByTool.has(entry.tool)) mergedByTool.set(entry.tool, entry); }
      return res.json({ tools: Array.from(mergedByTool.values()) });
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Failed to load assistant tools' });
    }
  }

  async assistantSkills(req: Request, res: Response) {
    try {
      const runtime = this.runtimeFactory.createAssistantRuntime(req);
      const skills = await runtime.listSkills();
      return res.json({ skills });
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Failed to load assistant skills' });
    }
  }

  async executeAssistantLegacy(req: Request, res: Response) {
    this.setAssistantDeprecationHeaders(res, '/api/forge/admin/assistant/actions/execute');
    return this.executeAssistantActions(req, res);
  }

  async continueAssistantSession(req: Request, res: Response) {
    return SessionContinueHandler.handle(req, res, this.depsFor(req));
  }

  async assistantReasoningReport(req: Request, res: Response) {
    return SessionManagementHandlers.assistantReasoningReport(req, res, this.depsFor(req));
  }

  async assistantSessions(req: Request, res: Response) {
    return SessionManagementHandlers.assistantSessions(req, res, this.depsFor(req));
  }

  async assistantSession(req: Request, res: Response) {
    return SessionManagementHandlers.assistantSession(req, res, this.depsFor(req));
  }

  async forkAssistantSession(req: Request, res: Response) {
    return SessionManagementHandlers.forkAssistantSession(req, res, this.depsFor(req));
  }

  async deleteAssistantSession(req: Request, res: Response) {
    return SessionManagementHandlers.deleteAssistantSession(req, res, this.depsFor(req));
  }

}
