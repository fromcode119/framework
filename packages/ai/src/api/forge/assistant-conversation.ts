import { randomUUID } from 'node:crypto';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { IAssistantChange } from '@ai/admin-assistant-runtime/interfaces/assistant-change.interface';
import { IAssistantRuntimeAction } from '@ai/admin-assistant-runtime/interfaces/assistant-runtime-action.interface';
import { IAssistantHistoryEntry } from '@ai/api/forge/interfaces/assistant-history-entry.interface';

/** A saved conversation: the changes proposed in it, and how much of it the model reads again. */
export class AssistantConversation {
  /** Older messages stay on screen; the model gets the last ones, or every question costs more than the one before. */
  private static readonly MODEL_MESSAGES = 24;

  static proposed(actions: IAssistantRuntimeAction[]): IAssistantChange[] {
    return actions.map((action) => ({ id: randomUUID(), state: AssistantChangeState.WAITING, action }));
  }

  static findChange(history: IAssistantHistoryEntry[], changeId: string): IAssistantChange | undefined {
    return history.flatMap((entry) => entry.changes ?? []).find((change) => change.id === changeId);
  }

  static replaceChange(history: IAssistantHistoryEntry[], next: IAssistantChange): IAssistantHistoryEntry[] {
    return history.map((entry) => (
      entry.changes ? { ...entry, changes: entry.changes.map((change) => (change.id === next.id ? next : change)) } : entry
    ));
  }

  /** The model is told what became of its proposals; it cannot see the buttons the person pressed. */
  static forModel(history: IAssistantHistoryEntry[]): Array<Pick<IAssistantHistoryEntry, 'role' | 'content'>> {
    return history.slice(-AssistantConversation.MODEL_MESSAGES).map(({ role, content, changes }) => ({
      role,
      content: changes?.length ? `${content}\n${changes.map(AssistantConversation.outcome).join('\n')}` : content,
    }));
  }

  private static outcome(change: IAssistantChange): string {
    return `[proposed change "${change.action.preview?.title}": ${change.state.value}; ${JSON.stringify({ tool: change.action.tool, target: change.action.preview?.target })}]`;
  }
}
