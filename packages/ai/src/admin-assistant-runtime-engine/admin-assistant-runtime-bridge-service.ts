import { McpBridgeFactory, IMcpBridge, IMcpToolDefinition } from '@fromcode119/mcp';
import { McpContentTools } from '@ai/admin-assistant-runtime/helpers/mcp-content-tools';
import { McpMiscTools } from '@ai/admin-assistant-runtime/helpers/mcp-misc-tools';
import { McpVersionTools } from '@ai/admin-assistant-runtime/helpers/mcp-version-tools';
import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { IAssistantToolSummary } from '@ai/admin-assistant-runtime/interfaces/assistant-tool-summary.interface';

/**
 * The tools one person's assistant may use: the site's records, versions and settings, the platform's
 * management tools, and what active extensions add.
 *
 * Each tool is offered only to somebody who holds its permission. The chat route itself asks for no
 * more than reading content, so without this a content editor could change plugin settings by asking.
 */
export class AdminAssistantRuntimeBridgeService {
  /** What a tool that names no permission is held to: such tools report on the platform's plugins. */
  private static readonly UNDECLARED_PERMISSION = 'system:view';

  constructor(private readonly options: IAdminAssistantRuntimeOptions) {}

  async buildBridge(dryRun: boolean): Promise<IMcpBridge> {
    return McpBridgeFactory.create({ tools: await this.buildTools(dryRun) });
  }

  async buildTools(dryRun: boolean): Promise<IMcpToolDefinition[]> {
    const byName = new Map<string, IMcpToolDefinition>();
    const added = await this.options.resolveAdditionalTools?.({ dryRun }) ?? [];
    const all = [
      ...McpContentTools.build(this.options, dryRun),
      ...McpVersionTools.build(this.options, dryRun),
      ...McpMiscTools.build(this.options, dryRun),
      ...added,
    ];
    for (const tool of all) {
      // Tools from an extension's hook arrive as `Partial`; one without a name or a handler is no tool.
      if (tool?.tool && tool.handler) byName.set(tool.tool, { ...tool, tool: tool.tool, handler: tool.handler });
    }
    return this.permitted(Array.from(byName.values()));
  }

  async listTools(dryRun: boolean = true): Promise<IAssistantToolSummary[]> {
    return (await this.buildTools(dryRun)).map((tool) => ({
      tool: tool.tool,
      description: tool.description,
      readOnly: tool.readOnly === true,
      metadata: tool.metadata,
    }));
  }

  private async permitted(tools: IMcpToolDefinition[]): Promise<IMcpToolDefinition[]> {
    const permissionOf = (tool: IMcpToolDefinition) => tool.permission || AdminAssistantRuntimeBridgeService.UNDECLARED_PERMISSION;
    const permissions = Array.from(new Set(tools.map(permissionOf)));
    const held = await Promise.all(permissions.map((permission) => this.options.holdsPermission(permission)));
    const granted = new Set(permissions.filter((_, index) => held[index]));
    return tools.filter((tool) => granted.has(permissionOf(tool)));
  }
}
