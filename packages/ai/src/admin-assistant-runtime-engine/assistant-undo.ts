import { AssistantActionType } from '@ai/admin-assistant-runtime/enums/assistant-action-type.enum';
import { IAssistantRuntimeAction } from '@ai/admin-assistant-runtime/interfaces/assistant-runtime-action.interface';

/**
 * The action that puts back what a saved change replaced, or nothing when it cannot be put back
 * exactly — a value that did not exist before has no write that removes it again.
 */
export class AssistantUndo {
  static of(tool: string, input: Record<string, any>, output: any): IAssistantRuntimeAction | undefined {
    const changed: Array<{ field: string; before: unknown }> = Array.isArray(output?.changedFields) ? output.changedFields : [];
    if (changed.length === 0 || changed.some((entry) => entry.before === undefined)) return undefined;
    const before = Object.fromEntries(changed.map((entry) => [entry.field, entry.before]));

    switch (tool) {
      case 'content.update':
        return AssistantUndo.call(tool, { collectionSlug: output.target.collectionSlug, id: output.target.id, data: before });
      case 'settings.set':
        return changed[0].before === null ? undefined : AssistantUndo.call(tool, { key: input.key, value: changed[0].before });
      case 'plugins.settings.update':
      case 'themes.config.update':
        return AssistantUndo.call(tool, { slug: input.slug, config: before });
      default:
        return undefined;
    }
  }

  private static call(tool: string, input: Record<string, any>): IAssistantRuntimeAction {
    return { type: AssistantActionType.MCP_CALL, tool, input };
  }
}
