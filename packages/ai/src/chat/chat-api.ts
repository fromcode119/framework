import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { AssistantFailureReason } from '@ai/admin-assistant-runtime/enums/assistant-failure-reason.enum';
import { IAssistantChange } from '@ai/admin-assistant-runtime/interfaces/assistant-change.interface';
import { IChatChange } from '@ai/chat/interfaces/chat-change.interface';
import { IChatEntry } from '@ai/chat/interfaces/chat-entry.interface';
import { IChatFailure } from '@ai/chat/interfaces/chat-failure.interface';
import { IChatOverview } from '@ai/chat/interfaces/chat-overview.interface';
import { AssistantRole } from '@ai/enums/assistant-role.enum';

/** The assistant's endpoints, as the chat uses them. Values that travel as words come back as their enums here. */
export class ChatApi {
  private static readonly BASE = '/forge/admin/assistant';

  constructor(private readonly api: any) {}

  overview(): Promise<IChatOverview> {
    return this.api.get(`${ChatApi.BASE}/sessions`);
  }

  async open(threadId: string): Promise<IChatEntry[]> {
    const { session } = await this.api.get(ChatApi.thread(threadId));
    return session.messages.map((entry: any) => ({
      role: AssistantRole.resolve(entry.role), content: entry.content, changes: entry.changes?.map(ChatApi.change), screen: entry.screen,
    }));
  }

  remove(threadId: string): Promise<unknown> {
    return this.api.delete(ChatApi.thread(threadId));
  }

  async ask(threadId: string, message: string): Promise<IChatEntry> {
    const answer = await this.api.post(`${ChatApi.BASE}/chat`, { message, sessionId: threadId, locale: document.documentElement.lang });
    return { role: AssistantRole.ASSISTANT, content: answer.message, changes: answer.changes.map(ChatApi.change), screen: answer.screen };
  }

  async decide(threadId: string, change: IAssistantChange, decision: AssistantChangeDecision, fields?: string[]): Promise<IChatChange> {
    const answer = await this.api.post(`${ChatApi.thread(threadId)}/changes/${change.id}`, { decision, fields });
    return { ...ChatApi.change(answer.change), moved: answer.moved };
  }

  /** The site's page for a path or a record, as the site serves it; null when it has none. */
  async page(query: Record<string, string>): Promise<{ url: string; path: string; html: string } | null> {
    return (await this.api.get(`${ChatApi.BASE}/page?${new URLSearchParams(query)}`)).page;
  }

  /** The files go to the site's media library, so the assistant can put them in a record. */
  async upload(file: File): Promise<{ id: string; name: string; url: string }> {
    const form = new FormData();
    form.append('file', file);
    const saved = await this.api.post('/media/upload', form);
    return { id: String(saved.id), name: file.name, url: saved.url };
  }

  static failure(error: any): IChatFailure {
    return { reason: AssistantFailureReason.fromValue(String(error?.data?.reason)) ?? AssistantFailureReason.of(String(error?.message)), detail: String(error?.message) };
  }

  private static thread(threadId: string): string {
    return `${ChatApi.BASE}/sessions/${encodeURIComponent(threadId)}`;
  }

  private static change(raw: any): IChatChange {
    return { ...raw, state: AssistantChangeState.fromValue(raw.state) };
  }
}
