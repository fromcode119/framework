import { AssistantSettingKeys } from '@ai/admin-assistant-runtime/helpers/assistant-setting-keys';
import { Request } from 'express';
import path from 'path';
import { PluginManager, ThemeManager } from '@fromcode119/core';
import { AuthManager } from '@fromcode119/auth';
import { SystemConstants } from '@fromcode119/core/client';
import { AssistantCopyUtils } from '@ai/assistant-copy';
import { AdminAssistantRuntimeEngine } from '@ai/admin-assistant-runtime-engine';
import { IDatabaseManager } from '@fromcode119/database';
import { ISystemSettingsAccess } from '@ai/api/interfaces/system-settings-access.interface';
import { AssistantManagementToolsService } from '@ai/api/forge/management-tools-service';
import { ExtensionToolsService } from '@ai/api/forge/extension-tools-service';
import { AssistantCatalogService } from '@ai/api/forge/catalog-service';
import { AssistantRuntimeContentResolver } from '@ai/api/forge/runtime-content-resolver';
import { AssistantRuntimeContentOperations } from '@ai/api/forge/runtime-content-operations';
import { PluginAssistantDiscoveryService } from '@ai/api/forge/plugin-assistant-discovery-service';
import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';

export class AssistantRuntimeFactoryService {
  constructor(
    private manager: PluginManager,
    private themeManager: ThemeManager,
    private restController: any,
    private db: IDatabaseManager,
    private managementTools: AssistantManagementToolsService,
    private catalog: AssistantCatalogService,
    private pluginAssistantDiscovery: PluginAssistantDiscoveryService,
    private promptKeys: { basic: string; advanced: string },
    private auth: AuthManager,
    private settings: ISystemSettingsAccess,
    private extensionTools: ExtensionToolsService,
  ) {}

  createAssistantRuntime(req: Request, aiClient?: any) {
    return new AdminAssistantRuntimeEngine(this.createRuntimeOptions(req, aiClient));
  }

  /**
   * The options close over per-request state (auth headers/cookies drive the restController), which
   * is why they are built per request. Exposed separately from the engine so the MCP source can
   * build the same tool set from a live request without constructing a runtime engine.
   */
  createRuntimeOptions(req: Request, aiClient?: any): IAdminAssistantRuntimeOptions {
    const user = (req as any).user;
    const frameworkRoot = process.cwd();
    const themesRoot = String((this.themeManager as any)?.themesRoot || '').trim() || path.join(frameworkRoot, 'themes');
    const contentResolver = new AssistantRuntimeContentResolver(
      this.restController,
      user,
      req.headers,
      (req as any).cookies,
    );

    const content = new AssistantRuntimeContentOperations(this.restController, contentResolver, req);

    const runtimeOptions = {
      aiClient: aiClient || null,
      holdsPermission: (permission: string) => this.auth.holdsPermission(req, [permission]),
      getCollections: () => this.catalog.getCollectionsContext(),
      getPlugins: () => this.manager.getSortedPlugins(this.manager.getPlugins()).map((plugin: any) => ({
        slug: String(plugin?.manifest?.slug || '').trim(),
        name: String(plugin?.manifest?.name || plugin?.manifest?.slug || '').trim(),
        version: String(plugin?.manifest?.version || '0').trim(),
        state: String(plugin?.state || 'unknown').trim(),
        capabilities: Array.isArray(plugin?.manifest?.capabilities) ? plugin.manifest.capabilities : [],
        path: String(plugin?.path || '').trim() || undefined,
      })),
      getThemes: () => this.themeManager.getThemes().map((theme: any) => ({
        slug: String(theme?.slug || '').trim(),
        name: String(theme?.name || theme?.slug || '').trim(),
        version: String(theme?.version || '').trim(),
        state: String(theme?.state || 'inactive').trim(),
        path: String(theme?.path || '').trim() || path.join(themesRoot, String(theme?.slug || '').trim()),
      })),
      findCollectionBySlug: (source: string, owner?: string) => this.catalog.findCollectionBySlug(source, owner),
      listContent: async (collection, options) => content.list(collection, options),
      resolveContent: async (collection, selector) => content.resolve(collection, selector),
      createContent: async (collection, payload) => content.create(collection, payload),
      updateContent: async (collection, targetId, payload) => content.update(collection, targetId, payload),
      listRecordVersions: async (collection, refId, versionOptions) => content.listVersions(collection, refId, versionOptions),
      getRecordVersion: async (collection, refId, version) => content.getVersion(collection, refId, version),
      restoreRecordVersion: async (collection, refId, version) => content.restoreVersion(collection, refId, version),
      getSetting: async (key: string) => {
        const refusal = AssistantSettingKeys.whyNotRead(key);
        if (refusal) throw new Error(refusal);
        const settings = await this.settings.read(req);
        return { found: key in settings, value: settings[key] ?? null };
      },
      upsertSetting: async (key: string, value: string) => {
        const refusal = AssistantSettingKeys.whyNotWrite(key, value);
        if (refusal) throw new Error(refusal);
        await this.settings.write(req, { [key]: value });
      },
      resolveAdditionalTools: async ({ dryRun }) => {
        const frameworkTools = this.managementTools.buildTools();
        const discoveredPluginTools = this.pluginAssistantDiscovery.buildTools();
        // Before the ones added by hook: of two with one name, this is the one that declares its input and permission.
        const extensionMcpTools = this.extensionTools.buildTools(user);
        try {
          const payload = await this.manager.hooks.call('assistant:tools:extend', { dryRun, tools: [] as any[] });
          const extensionTools = Array.isArray((payload as any)?.tools) ? (payload as any).tools : [];
          return this.mergeTools(frameworkTools, discoveredPluginTools, extensionMcpTools, extensionTools);
        } catch {
          return this.mergeTools(frameworkTools, discoveredPluginTools, extensionMcpTools);
        }
      },
      resolveAdditionalPromptLines: async ({ collections, tools }) => {
        const discoveredPromptLines = this.pluginAssistantDiscovery.buildPromptLines();
        try {
          const payload = await this.manager.hooks.call('assistant:prompt:extend', {
            lines: [] as string[],
            // An extension answers from its own process: it gets what these are, never the code behind them.
            collections: (Array.isArray(collections) ? collections : []).map((collection: any) => ({ slug: String(collection?.slug ?? ''), label: String(collection?.label ?? '') })),
            tools,
          });
          const lines = Array.isArray((payload as any)?.lines) ? (payload as any).lines : [];
          return this.mergePromptLines(discoveredPromptLines, lines);
        } catch {
          return this.mergePromptLines(discoveredPromptLines);
        }
      },
      resolveWorkspaceMap: async ({ collections, plugins, themes, tools }) => {
        const activeTheme = (Array.isArray(themes) ? themes : []).find(
          (theme: any) => String(theme?.state || '').toLowerCase() === 'active',
        ) || null;
        return {
          generatedAt: Date.now(),
          frameworkRoot,
          activeThemeSlug: activeTheme ? String(activeTheme.slug || '').trim() : undefined,
          plugins: (Array.isArray(plugins) ? plugins : []).map((plugin: any) => ({
            slug: String(plugin?.slug || '').trim(),
            name: String(plugin?.name || plugin?.slug || '').trim(),
            version: String(plugin?.version || '').trim() || undefined,
            state: String(plugin?.state || '').trim() || undefined,
            capabilities: Array.isArray(plugin?.capabilities)
              ? plugin.capabilities.map((cap: any) => String(cap || '').trim()).filter(Boolean)
              : undefined,
            path: String(plugin?.path || '').trim() || undefined,
          })),
          themes: (Array.isArray(themes) ? themes : []).map((theme: any) => ({
            slug: String(theme?.slug || '').trim(),
            name: String(theme?.name || theme?.slug || '').trim(),
            version: String(theme?.version || '').trim() || undefined,
            state: String(theme?.state || '').trim() || undefined,
            path: String(theme?.path || '').trim() || path.join(themesRoot, String(theme?.slug || '').trim()),
          })),
          collections: (Array.isArray(collections) ? collections : []).map((collection: any) => ({
            slug: String(collection?.slug || '').trim(),
            shortSlug: String(collection?.shortSlug || collection?.slug || '').trim(),
            label: String(collection?.label || collection?.slug || '').trim(),
            pluginSlug: String(collection?.pluginSlug || 'system').trim(),
            fieldNames: Array.isArray(collection?.raw?.fields)
              ? collection.raw.fields.map((field: any) => String(field?.name || '').trim()).filter(Boolean).slice(0, 50)
              : undefined,
          })),
          tools: (Array.isArray(tools) ? tools : [])
            .map((tool: any) => ({
              tool: String(tool?.tool || '').trim(),
              readOnly: tool?.readOnly === true,
            }))
            .filter((tool: any) => !!tool.tool),
        };
      },
      resolvePromptProfile: async ({ collections, plugins, tools }) => {
        const [basicStored, advancedStored] = await Promise.all([
          this.db.findOne(SystemConstants.TABLE.META, { key: this.promptKeys.basic }).catch(() => null),
          this.db.findOne(SystemConstants.TABLE.META, { key: this.promptKeys.advanced }).catch(() => null),
        ]);

        const defaultProfile = {
          basicSystem: String(basicStored?.value || '').trim() || undefined,
          advancedSystem: String(advancedStored?.value || '').trim() || undefined,
        };

        try {
          const payload = await this.manager.hooks.call('assistant:prompt:profile', {
            ...defaultProfile,
            collections,
            plugins,
            tools,
          });

          return {
            basicSystem: String((payload as any)?.basicSystem || defaultProfile.basicSystem || '').trim() || undefined,
            advancedSystem: String((payload as any)?.advancedSystem || defaultProfile.advancedSystem || '').trim() || undefined,
          };
        } catch {
          return defaultProfile;
        }
      },
      resolvePromptCopy: async ({ collections, plugins, tools }) => {
        const defaultCopy = {
          basic: [...AssistantCopyUtils.PROMPT_COPY.basic],
          advanced: [...AssistantCopyUtils.PROMPT_COPY.advanced],
        };
        try {
          const payload = await this.manager.hooks.call('assistant:prompt:copy', {
            ...defaultCopy,
            collections,
            plugins,
            tools,
          });
          const basic = Array.isArray((payload as any)?.basic)
            ? (payload as any).basic.map((line: any) => String(line || '').trim()).filter(Boolean)
            : defaultCopy.basic;
          const advanced = Array.isArray((payload as any)?.advanced)
            ? (payload as any).advanced.map((line: any) => String(line || '').trim()).filter(Boolean)
            : defaultCopy.advanced;
          return { basic, advanced };
        } catch {
          return defaultCopy;
        }
      },
      resolveSkills: async () => {
        try {
          const payload = await this.manager.hooks.call('assistant:skills:extend', { skills: [] as any[] });
          const extensionSkills = Array.isArray((payload as any)?.skills) ? (payload as any).skills : [];
          return extensionSkills;
        } catch {
          return [];
        }
      },
    };

    return runtimeOptions;
  }

  private mergePromptLines(...groups: any[][]): string[] {
    const merged = new Set<string>();
    for (const group of groups) {
      for (const line of Array.isArray(group) ? group : []) {
        const normalized = String(line || '').trim();
        if (normalized) {
          merged.add(normalized);
        }
      }
    }
    return Array.from(merged);
  }

  private mergeTools(...groups: any[][]): any[] {
    const merged = new Map<string, any>();
    for (const group of groups) {
      for (const tool of Array.isArray(group) ? group : []) {
        const toolName = String(tool?.tool || '').trim();
        if (toolName && !merged.has(toolName)) {
          merged.set(toolName, tool);
        }
      }
    }
    return Array.from(merged.values());
  }
}
