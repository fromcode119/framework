import { PluginManager, PluginTenantAccess } from '@fromcode119/core';
import { IMcpToolDefinition, McpSchema, McpToolRegistry } from '@fromcode119/mcp';

/**
 * What the extensions of the open site let the assistant do: the tools each one registers for MCP.
 *
 * The registry belongs to the whole process, so only the tools of extensions this site runs are given.
 * A tool that writes acts at once when it is called, and most have no dry run. It is therefore not called
 * while a change is being prepared: what it was asked to do is staged as one thing, under the name the
 * extension gave it, and it runs when the person saves.
 */
export class ExtensionToolsService {
  constructor(private readonly manager: PluginManager, private readonly registry: McpToolRegistry | undefined) {}

  buildTools(user: unknown): IMcpToolDefinition[] {
    if (!this.registry) return [];
    const running = new Set(this.manager.getPlugins()
      .filter((plugin: any) => String(plugin?.state?.value ?? plugin?.state ?? '').toLowerCase() === 'active' && PluginTenantAccess.isVisibleForCurrentTenant(plugin))
      .map((plugin: any) => String(plugin.manifest.slug)));
    // No request is handed over, so the sources that need one (the assistant's own tools) give nothing here.
    return this.registry.listTools()
      .filter(({ tool }) => running.has(tool.split('.')[0]))
      .map((summary) => ({ ...summary, handler: (input, context) => this.call(summary.tool, input ?? {}, context ?? {}, user) }));
  }

  private async call(name: string, input: Record<string, any>, context: Record<string, any>, user: unknown): Promise<unknown> {
    const tool = this.registry?.resolve(name);
    if (!tool) throw new Error(`"${name}" is not available any more.`);
    const wrong = McpSchema.whyRefused(tool.inputSchema ?? {}, input);
    if (wrong) throw new Error(wrong);
    if (tool.readOnly !== true && context.dryRun !== false) {
      return { dryRun: true, operation: { name: this.titleOf(tool, String(context.locale ?? '')), input } };
    }

    // An extension gets who is asking, never the request with its cookies.
    const output = await tool.handler(input, { user });
    if (output?.ok === false) throw new Error([output.error, output.detail].filter(Boolean).join(': ') || `"${name}" did not go through.`);
    return output;
  }

  /** The extension's own name for it, in the console's language when its dictionary has `admin.mcp.<tool>`. */
  private titleOf(tool: IMcpToolDefinition, locale: string): string {
    const declared = tool.title || tool.tool;
    const [owner, ...rest] = tool.tool.split('.');
    return locale ? this.manager.i18n.translateOrFallback(`${owner}.admin.mcp.${rest.join('.')}`, declared, {}, locale) : declared;
  }
}
