import { IAgentToolCall } from '@ai/admin-assistant-runtime/agent/interfaces/agent-tool-call.interface';
import { IAssistantChangePreview } from '@ai/admin-assistant-runtime/interfaces/assistant-change-preview.interface';
import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IAssistantChangeRow } from '@ai/admin-assistant-runtime/interfaces/assistant-change-row.interface';

/** Turns a tool's dry run into what the person is shown before anything is saved. */
export class AgentChangePreview {
  /** @param fields the fields of the record's collection, for the ones the model gave no everyday word for. */
  static from(call: IAgentToolCall, output: any, fields: Array<{ name: string; label?: unknown }> = [], screen?: IAssistantScreen): IAssistantChangePreview {
    return {
      title: output?.operation?.name || call.title || output?.visualPreview?.afterTitle || output?.visualPreview?.title || call.tool,
      recordName: output?.operation?.recordName || output?.visualPreview?.beforeTitle || output?.visualPreview?.title || undefined,
      rows: AgentChangePreview.rowsOf(call, output, fields),
      // A record that does not exist until it is saved has nothing to open yet.
      target: output?.operation?.target ?? AgentChangePreview.targetOf(output) ?? (Array.isArray(output?.changedFields) || output?.operation ? screen : undefined),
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

  /** The record a tool names as its own, when it names one. */
  static targetOf(output: any): IAssistantScreen | undefined {
    const target = output?.target;
    return target?.path ? { collectionSlug: target.collectionSlug, id: target.id, path: target.path } : undefined;
  }

  /**
   * Something an extension will do is one thing, taken or left whole. What it is called comes from the
   * extension: the model's words may describe it wrongly, and nothing here can be compared with what is there now.
   */
  private static operationRow(call: IAgentToolCall, { name, details }: { name: string; details?: Record<string, unknown> }): IAssistantChangeRow {
    return { field: call.tool, label: name, before: null, after: details && Object.keys(details).length ? details : undefined, operation: true };
  }

  private static rowsOf(call: IAgentToolCall, output: any, fields: Array<{ name: string; label?: unknown }>): IAssistantChangeRow[] {
    if (output?.operation) return [AgentChangePreview.operationRow(call, output.operation)];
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
