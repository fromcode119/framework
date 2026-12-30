import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { IAssistantChange } from '@ai/admin-assistant-runtime/interfaces/assistant-change.interface';

/**
 * A proposed change with only the values the person kept ticked.
 *
 * Only what was proposed can be kept: names that are not in the change are ignored. A change whose values
 * go together — a new record, a single setting — is kept whole.
 */
export class AssistantChangePart {
  /** Where each tool that writes several values at once takes them from. */
  private static readonly VALUES = new Map([['content.update', 'data'], ['plugins.settings.update', 'config'], ['themes.config.update', 'config']]);

  /** Whether some of its values can be saved without the others. */
  static isSeparable({ action }: IAssistantChange): boolean {
    const values = action.input?.[AssistantChangePart.VALUES.get(String(action.tool)) ?? ''];
    return Boolean(values && action.preview?.rows.every((row) => Object.hasOwn(values, row.field)));
  }

  static of(change: IAssistantChange, decision: AssistantChangeDecision, fields: unknown): IAssistantChange {
    const { action } = change;
    const { preview, input } = action;
    const holder = AssistantChangePart.VALUES.get(String(action.tool));
    if (decision !== AssistantChangeDecision.SAVE || !Array.isArray(fields) || !holder || !preview || !input?.[holder]) return change;

    const values: Record<string, unknown> = input[holder];
    const rows = preview.rows.filter((row) => fields.includes(row.field));
    if (!AssistantChangePart.isSeparable(change) || rows.length === 0 || rows.length === preview.rows.length) return change;

    const leftOut = preview.rows.map((row, place) => ({ ...row, place })).filter((row) => !fields.includes(row.field));
    const left = new Set(leftOut.map((row) => row.field));
    return {
      ...change,
      action: {
        ...action,
        input: { ...input, [holder]: Object.fromEntries(Object.entries(values).filter(([field]) => !left.has(field))) },
        preview: { ...preview, rows, leftOut },
      },
    };
  }
}
