import { IMcpToolDefinition } from '@fromcode119/mcp';
import { IAssistantClient } from '@ai/interfaces/assistant-client.interface';
import { IAssistantCollectionContext } from '@ai/admin-assistant-runtime/interfaces/assistant-collection-context.interface';
import { IAssistantPluginContext } from '@ai/admin-assistant-runtime/interfaces/assistant-plugin-context.interface';
import { IAssistantThemeContext } from '@ai/admin-assistant-runtime/interfaces/assistant-theme-context.interface';
import { IAssistantToolSummary } from '@ai/admin-assistant-runtime/interfaces/assistant-tool-summary.interface';
import { IAssistantWorkspaceMap } from '@ai/admin-assistant-runtime/interfaces/assistant-workspace-map.interface';
import { IAssistantSkillDefinition } from '@ai/admin-assistant-runtime/interfaces/assistant-skill-definition.interface';
import { IAssistantSettingValue } from '@ai/admin-assistant-runtime/interfaces/assistant-setting-value.interface';
import { IAssistantPromptProfile } from '@ai/admin-assistant-runtime/interfaces/assistant-prompt-profile.interface';
import { IAssistantPromptCopy } from '@ai/admin-assistant-runtime/interfaces/assistant-prompt-copy.interface';

export interface IAdminAssistantRuntimeOptions {
  // `Partial` because this ultimately flows in from `resolveAssistantClientFromRequest`'s
  // `client: any`, which is not guaranteed to actually implement `chat` — the `typeof
  // aiClient.chat !== 'function'` "is configured" guards below are real narrowing, not decoration.
  aiClient?: Partial<IAssistantClient> | null;
  getCollections: () => IAssistantCollectionContext[];
  getPlugins?: () => IAssistantPluginContext[];
  getThemes?: () => IAssistantThemeContext[];
  findCollectionBySlug: (source: string, owner?: string) => IAssistantCollectionContext | null | undefined;
  listContent?: (
    collection: IAssistantCollectionContext,
    options: { limit?: number; offset?: number; context?: Record<string, any> }
  ) => Promise<{ docs: any[]; totalDocs?: number; limit?: number; offset?: number }>;
  resolveContent?: (
    collection: IAssistantCollectionContext,
    selector: {
      id?: string | number;
      slug?: string;
      permalink?: string;
      where?: Record<string, any>;
    },
    context: Record<string, any>
  ) => Promise<any | null>;
  createContent: (
    collection: IAssistantCollectionContext,
    payload: Record<string, any>,
    context: Record<string, any>
  ) => Promise<any>;
  updateContent?: (
    collection: IAssistantCollectionContext,
    targetId: string | number,
    payload: Record<string, any>,
    context: Record<string, any>
  ) => Promise<any>;
  listRecordVersions?: (
    collection: IAssistantCollectionContext,
    refId: string | number,
    options: { limit?: number; offset?: number }
  ) => Promise<{ docs: any[]; totalDocs?: number; limit?: number; offset?: number }>;
  getRecordVersion?: (
    collection: IAssistantCollectionContext,
    refId: string | number,
    version: number
  ) => Promise<any | null>;
  restoreRecordVersion?: (
    collection: IAssistantCollectionContext,
    refId: string | number,
    version: number
  ) => Promise<any>;
  getSetting: (key: string) => Promise<IAssistantSettingValue>;
  upsertSetting: (key: string, value: string) => Promise<void>;
  // `Partial` because this ultimately merges in plugin-hook-supplied tools (`assistant:tools:extend`),
  // which are not guaranteed to satisfy the contract — the bridge builders validate every entry
  // (`typeof tool.handler !== 'function'`) before trusting it as a real `IMcpToolDefinition`.
  resolveAdditionalTools?: (context: { dryRun: boolean }) => Promise<Array<Partial<IMcpToolDefinition>>> | Array<Partial<IMcpToolDefinition>>;
  resolveAdditionalPromptLines?: (context: {
    collections: IAssistantCollectionContext[];
    tools: IAssistantToolSummary[];
  }) => Promise<string[]> | string[];
  resolveWorkspaceMap?: (context: {
    collections: IAssistantCollectionContext[];
    plugins: IAssistantPluginContext[];
    themes: IAssistantThemeContext[];
    tools: IAssistantToolSummary[];
  }) => Promise<IAssistantWorkspaceMap> | IAssistantWorkspaceMap;
  resolvePromptProfile?: (context: {
    collections: IAssistantCollectionContext[];
    plugins: IAssistantPluginContext[];
    tools: IAssistantToolSummary[];
  }) => Promise<IAssistantPromptProfile> | IAssistantPromptProfile;
  resolvePromptCopy?: (context: {
    collections: IAssistantCollectionContext[];
    plugins: IAssistantPluginContext[];
    tools: IAssistantToolSummary[];
  }) => Promise<IAssistantPromptCopy> | IAssistantPromptCopy;
  /** Whether the person driving the assistant holds a platform permission, by their roles on this site. */
  holdsPermission: (permission: string) => Promise<boolean>;
  resolveSkills?: () => Promise<IAssistantSkillDefinition[]> | IAssistantSkillDefinition[];
  now?: () => string;
}
