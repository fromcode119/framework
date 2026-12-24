import { IAgentToolCall } from '@ai/admin-assistant-runtime/agent/interfaces/agent-tool-call.interface';
import { IAssistantChangeTarget } from '@ai/admin-assistant-runtime/interfaces/assistant-change-target.interface';
import { IAssistantChangePreview } from '@ai/admin-assistant-runtime/interfaces/assistant-change-preview.interface';
import { IAssistantChangeRow } from '@ai/admin-assistant-runtime/interfaces/assistant-change-row.interface';

/** Turns a tool's dry run into what the person is shown before anything is saved. */
export class AgentChangePreview {
  /** @param fields the fields of the record's collection, for the ones the model gave no everyday word for. */
  static from(call: IAgentToolCall, output: any, fields: Array<{ name: string; label?: unknown }> = []): IAssistantChangePreview {
    return {
      title: call.title || output?.visualPreview?.afterTitle || output?.visualPreview?.title || call.tool,
      rows: AgentChangePreview.rowsOf(call, output, fields),
      target: AgentChangePreview.targetOf(output),
    };
  }

  /** The model's word, else the field's own label, else its name spelled as words. Never a path. */
  static labelOf(field: string, said?: string, fields: Array<{ name: string; label?: unknown }> = []): string {
    if (said && said !== field) return String(said);
    const root = field.split(/[.[]/)[0];
    const declared = fields.find((entry) => entry.name === root)?.label;
    if (declared && typeof declared === 'string') return declared;
    const words = root.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  /** Nothing to open for a setting, nor for a record that does not exist until it is saved. */
  static targetOf(output: any): IAssistantChangeTarget | undefined {
    const target = output?.target;
    return target?.path ? { collectionSlug: target.collectionSlug, id: target.id, path: target.path } : undefined;
  }

  private static rowsOf(call: IAgentToolCall, output: any, fields: Array<{ name: string; label?: unknown }>): IAssistantChangeRow[] {
    const label = (field: string) => AgentChangePreview.labelOf(field, call.fieldNames[field], fields);
    if (Array.isArray(output?.changedFields)) {
      return output.changedFields.map((entry: any) => ({
        field: entry.field, label: label(entry.field), before: entry.before ?? null, after: entry.after ?? null,
      }));
    }
    // Nothing to compare with: a new record, or an operation such as switching a plugin on.
    const values = output?.preview ?? call.input;
    return Object.entries(values).map(([field, after]) => ({ field, label: label(field), before: null, after }));
  }
}
