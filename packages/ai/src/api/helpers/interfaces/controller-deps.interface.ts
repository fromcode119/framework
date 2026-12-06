import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { Request, Response } from 'express';
import { PluginManager, ThemeManager } from '@fromcode119/core';
import { IDatabaseManager } from '@fromcode119/database';

import { AssistantManagementToolsService } from '@ai/api/forge/management-tools-service';
import { AssistantSessionStore } from '@ai/api/forge/session-store';
import { AssistantCatalogService } from '@ai/api/forge/catalog-service';
import { AssistantRuntimeFactoryService } from '@ai/api/forge/runtime-factory-service';
import { AssistantRequestPayloadService } from '@ai/api/forge/request-payload-service';
import { EnhancedContextManager } from '@ai/api/forge/enhanced-context-manager';
import { ReasoningChainTracker } from '@ai/api/forge/reasoning-chain-tracker';
import { IntelligentToolSelector } from '@ai/api/forge/intelligent-tool-selector';
import { TaskComplexityDetector } from '@ai/api/forge/task-complexity-detector';

/** Dependencies bundle passed to controller helper handlers. */
export interface IControllerDeps {
  db: IDatabaseManager;
  manager: PluginManager;
  themeManager: ThemeManager;
  sessions: AssistantSessionStore;
  catalog: AssistantCatalogService;
  runtimeFactory: AssistantRuntimeFactoryService;
  payloadService: AssistantRequestPayloadService;
  managementTools: AssistantManagementToolsService;
  complexityDetector: TaskComplexityDetector;
  toolSelector: IntelligentToolSelector;
  activeSessions: Map<string, { context: EnhancedContextManager; reasoning: ReasoningChainTracker }>;
  // Utility function references (bound to controller instance)
  getSessionTrackers: (id: string) => { context: EnhancedContextManager; reasoning: ReasoningChainTracker };
  recordReasoningStep: (id: string | undefined, thinking: string, input: Record<string, any>, output: Record<string, any>, confidence?: number) => void;
  getReasoningReport: (id: string | undefined) => string | null;
  emitAssistantTelemetry: (event: string, payload: Record<string, any>) => Promise<void>;
  getStoredAiProviderConfig: (key: string) => Promise<Record<string, any>>;
  normalizeAssistantCheckpoint: (input: any) => any;
  prepareContextForLLM: (sessionId: string | undefined, history: Array<{ role: AssistantRole; content: string }>) => Promise<Array<{ role: AssistantRole; content: string }>>;
  restoreSessionContext: (sessionId: string, session: any) => Promise<EnhancedContextManager>;
  resolveAssistantClientFromRequest: (req: Request) => Promise<{ client: any; provider: string }>;
  createAssistantRuntime: (req: Request, aiClient?: any) => any;
  setAssistantDeprecationHeaders: (res: Response, replacementPath: string) => void;
  trimTrailingSlash: (value: string) => string;
}
