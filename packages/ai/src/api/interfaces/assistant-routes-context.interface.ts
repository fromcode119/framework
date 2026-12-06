import { PluginManager, ThemeManager } from '@fromcode119/core';
import { AuthManager } from '@fromcode119/auth';
import { McpToolRegistry } from '@fromcode119/mcp';
import { IRestController } from '@ai/api/interfaces/rest-controller.interface';

export interface IAssistantRoutesContext {
  manager: PluginManager;
  themeManager: ThemeManager;
  auth: AuthManager;
  restController: IRestController;
  /** Framework MCP registry — injected by AiExtension from context.services.mcp so the assistant tools list there too. */
  mcp?: McpToolRegistry;
}
