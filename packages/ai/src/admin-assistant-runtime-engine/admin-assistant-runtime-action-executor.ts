import { AssistantActionType } from '@ai/admin-assistant-runtime/enums/assistant-action-type.enum';
import { IMcpBridge } from '@fromcode119/mcp';
import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { IAssistantRuntimeAction } from '@ai/admin-assistant-runtime/interfaces/assistant-runtime-action.interface';
import { IAssistantExecuteInput } from '@ai/admin-assistant-runtime/interfaces/assistant-execute-input.interface';
import { IAssistantExecuteResult } from '@ai/admin-assistant-runtime/interfaces/assistant-execute-result.interface';
import { AssistantUndo } from '@ai/admin-assistant-runtime-engine/assistant-undo';
import { AssistantSettingKeys } from '@ai/admin-assistant-runtime/helpers/assistant-setting-keys';

export class AdminAssistantRuntimeActionExecutor {
  constructor(private readonly options: IAdminAssistantRuntimeOptions) {}

  async executeActions(
    input: IAssistantExecuteInput,
    createBridge: (dryRun: boolean) => Promise<IMcpBridge>,
  ): Promise<IAssistantExecuteResult> {
    const actions = this.sanitizeActions(Array.isArray(input?.actions) ? input.actions : []);
    const dryRun = input?.dryRun !== false;
    const context = input?.context || {};
    const mcpBridge = await createBridge(dryRun);

    if (!actions.length) {
      throw new Error('actions are required');
    }

    const results: any[] = [];
    for (const rawAction of actions) {
      const type = String(rawAction.type.value);
      if (!type) {
        results.push({ ok: false, error: 'Missing action type' });
        continue;
      }

      if (type === 'create_content') {
        await this.executeCreateContent(rawAction, dryRun, context, results);
        continue;
      }
      if (type === 'update_setting') {
        await this.executeUpdateSetting(rawAction, dryRun, results);
        continue;
      }
      if (type === 'mcp_call') {
        await this.executeMcpCall(rawAction, dryRun, context, mcpBridge, results);
        continue;
      }

      results.push({ ok: false, type, error: `Unsupported action type: ${type}` });
    }

    return {
      success: results.some((item) => item.ok),
      dryRun,
      results,
    };
  }

  private sanitizeActions(actions: any[]): IAssistantRuntimeAction[] {
    return (Array.isArray(actions) ? actions : [])
      .filter((action: any) => action && typeof action === 'object')
      .map((action: any) => ({
        // `fromValue` answers nothing for an unknown kind, where `resolve` would call it a new record.
        type: AssistantActionType.fromValue(String(action.type)),
        collectionSlug: action.collectionSlug ? String(action.collectionSlug) : undefined,
        data: action.data && typeof action.data === 'object' ? action.data : undefined,
        key: action.key ? String(action.key) : undefined,
        value: action.value !== undefined ? String(action.value) : undefined,
        reason: action.reason ? String(action.reason) : undefined,
        tool: action.tool ? String(action.tool) : undefined,
        input: action.input && typeof action.input === 'object' ? action.input : undefined,
      }))
      .filter((action: any) => !!action.type) as IAssistantRuntimeAction[];
  }

  private async executeCreateContent(
    rawAction: IAssistantRuntimeAction,
    dryRun: boolean,
    context: Record<string, any>,
    results: any[],
  ): Promise<void> {
    const type = String(rawAction.type.value);
    const collectionSlug = String(rawAction?.collectionSlug || '').trim();
    const payload = rawAction?.data && typeof rawAction.data === 'object' ? rawAction.data : {};
    if (!(await this.options.holdsPermission('content:write'))) {
      results.push({ ok: false, type, collectionSlug, error: 'Not permitted' });
      return;
    }
    const collection = this.options.findCollectionBySlug(collectionSlug);
    if (!collection) {
      results.push({ ok: false, type, collectionSlug, error: `Unknown collection: ${collectionSlug}` });
      return;
    }
    if (dryRun) {
      results.push({ ok: true, dryRun: true, type, collectionSlug: collection.slug, preview: payload });
      return;
    }
    const created = await this.options.createContent(collection, payload, context);
    results.push({ ok: true, type, collectionSlug: collection.slug, id: created?.id, item: created });
  }

  private async executeUpdateSetting(
    rawAction: IAssistantRuntimeAction,
    dryRun: boolean,
    results: any[],
  ): Promise<void> {
    const type = String(rawAction.type.value);
    const key = String(rawAction?.key || '').trim();
    const value = String(rawAction?.value ?? '').trim();
    if (!key) {
      results.push({ ok: false, type, error: 'Missing setting key' });
      return;
    }

    // The permission `settings.set` asks for: this older kind of action writes the same thing.
    if (!(await this.options.holdsPermission('system:manage'))) {
      results.push({ ok: false, type, key, error: 'Not permitted' });
      return;
    }

    const refusal = AssistantSettingKeys.whyNotWrite(key, value);
    if (refusal) {
      results.push({ ok: false, type, key, error: refusal });
      return;
    }
    if (dryRun) {
      results.push({ ok: true, dryRun: true, type, key, value });
      return;
    }

    await this.options.upsertSetting(key, value);
    results.push({ ok: true, type, key, value });
  }

  private async executeMcpCall(
    rawAction: IAssistantRuntimeAction,
    dryRun: boolean,
    context: Record<string, any>,
    mcpBridge: IMcpBridge,
    results: any[],
  ): Promise<void> {
    const type = String(rawAction.type.value);
    const tool = String(rawAction?.tool || '').trim();
    const callInput = rawAction?.input && typeof rawAction.input === 'object' ? rawAction.input : {};
    if (!tool) {
      results.push({ ok: false, type, error: 'Missing MCP tool name' });
      return;
    }

    const callResult = await mcpBridge.call({
      tool,
      input: callInput,
      context: { ...context, dryRun },
    });
    if (!callResult.ok) {
      results.push({ ok: false, type, tool, input: callInput, error: callResult.error || 'MCP call failed' });
      return;
    }
    results.push({ ok: true, type, tool, input: callInput, dryRun, output: callResult.output, undo: dryRun ? undefined : AssistantUndo.of(tool, callInput, callResult.output) });
  }
}
