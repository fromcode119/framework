import { PluginContextRegistry } from '@fromcode119/react';
import { Reactor, bound, prop, state } from '@fromcode119/react-class-components';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { ChangeGroup } from '@ai/chat/change-group';
import { ChatApi } from '@ai/chat/chat-api';
import { IChatChange } from '@ai/chat/interfaces/chat-change.interface';
import { IChatEntry } from '@ai/chat/interfaces/chat-entry.interface';
import { IChatKit } from '@ai/chat/interfaces/chat-kit.interface';
import { IChatHost } from '@ai/chat/interfaces/chat-host.interface';
import { IPointedPlace } from '@ai/chat/interfaces/pointed-place.interface';
import { SitePages } from '@ai/chat/site/site-pages';
import { IChatThread } from '@ai/chat/interfaces/chat-thread.interface';
import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { AiText } from '@ai/i18n/ai-text';

/**
 * What the chat knows and does: the conversations, the open one, and the person's answers to the changes in it.
 *
 * The server keeps every conversation; this holds the open one and nothing else. The open one is in the
 * address, so a reload or a shared bookmark comes back to it.
 */
export class AssistantChatState extends Reactor {
  protected static readonly MAX_LENGTH = 2800;
  private static readonly THREAD_PARAM = 'chat';

  static contextType = PluginContextRegistry.Context;

  @prop declare kit: IChatKit;
  @prop declare host: IChatHost;

  @state protected ready = false;
  @state protected connected = true;
  @state protected canConnect = false;
  @state protected threads: IChatThread[] = [];
  @state protected threadId = '';
  @state protected entries: IChatEntry[] = [];
  @state protected draft = '';
  @state protected files: Array<{ id: string; name: string; url: string }> = [];
  /** Places pointed at, to go with the next message. */
  @state protected pointed: IPointedPlace[] = [];
  /** The places taken off a proposal before saving it. */
  @state protected unticked: ReadonlySet<string> = new Set();
  /** The answer and the number in it that was asked to be shown; the latest answer until then. */
  @state protected focus: { entry: number; number: number; at: number } | null = null;
  /** The conversations an answer is being written in; another can be read, or asked, meanwhile. */
  @state protected asking: string[] = [];
  @state protected sideOpen = false;
  @state protected removing: IChatThread | null = null;
  /** Something outside the messages did not go through: what it was, in words. */
  @state protected trouble = '';

  private sitePages: SitePages | null = null;

  private get api(): ChatApi {
    return new ChatApi((this.context as any).api);
  }

  protected get pages(): SitePages {
    this.sitePages ??= new SitePages(this.api);
    return this.sitePages;
  }

  protected get busy(): boolean {
    return this.asking.includes(this.threadId);
  }

  protected get threadTitle(): string {
    return this.threads.find((thread) => thread.id === this.threadId)?.title ?? '';
  }

  componentDidMount(): void {
    void this.start();
  }

  private async start(): Promise<void> {
    await this.trying(async () => {
      await this.refresh();
      const asked = new URLSearchParams(window.location.search).get(AssistantChatState.THREAD_PARAM);
      if (asked && this.threads.some((thread) => thread.id === asked)) await this.show(asked);
    });
    this.ready = true;
  }

  private async refresh(): Promise<void> {
    const overview = await this.api.overview();
    this.threads = overview.sessions;
    this.connected = overview.connected;
    this.canConnect = overview.canConnect;
  }

  private async trying(work: () => Promise<void>): Promise<void> {
    this.trouble = '';
    try {
      await work();
    } catch (error: any) {
      this.trouble = AiText.t('ai.trouble', { detail: error.message });
    }
  }

  private async show(threadId: string): Promise<void> {
    const entries = await this.api.open(threadId);
    this.enter(threadId, entries);
  }

  private enter(threadId: string, entries: IChatEntry[]): void {
    this.threadId = threadId;
    this.entries = entries;
    this.sideOpen = false;
    this.focus = null;
    const address = new URL(window.location.href);
    if (threadId) address.searchParams.set(AssistantChatState.THREAD_PARAM, threadId);
    else address.searchParams.delete(AssistantChatState.THREAD_PARAM);
    window.history.replaceState(window.history.state, '', address);
  }

  @bound protected begin(): void {
    this.trouble = '';
    this.enter('', []);
  }

  @bound protected openThread(threadId: string): void {
    if (threadId === this.threadId) this.sideOpen = false;
    else void this.trying(() => this.show(threadId));
  }

  @bound protected toggleSide(): void {
    this.sideOpen = !this.sideOpen;
  }

  @bound protected write(text: string): void {
    this.draft = text;
  }

  @bound protected attach(files: File[]): void {
    void this.trying(async () => {
      for (const file of files) {
        const saved = await this.api.upload(file);
        this.files = [...this.files, saved];
      }
    });
  }

  @bound protected detach(id: string): void {
    this.files = this.files.filter((file) => file.id !== id);
    this.pointed = this.pointed.filter((place) => place.id !== id);
  }

  @bound protected send(): void {
    const pointed = this.pointed.map(({ text, page, path }) => `- ${AiText.t('ai.pointedAt', { text, page, path })}`).join('\n');
    const attached = this.files.map((file) => `- [${file.name}](${file.url})`).join('\n');
    const message = [this.draft.trim(), pointed && `${AiText.t('ai.pointed')}\n${pointed}`, attached && `${AiText.t('ai.attached')}\n${attached}`].filter(Boolean).join('\n\n');
    this.draft = '';
    this.files = [];
    this.pointed = [];
    void this.ask(message);
  }

  @bound protected suggest(text: string): void {
    void this.ask(text);
  }

  /** The last question again, after the reason it got no answer was put right. */
  @bound protected askAgain(): void {
    const last = this.entries[this.entries.length - 1];
    this.entries = this.entries.slice(0, -1);
    void this.ask(last.content);
  }

  private async ask(message: string): Promise<void> {
    if (!this.threadId) this.enter(crypto.randomUUID(), []);
    const threadId = this.threadId;
    this.entries = [...this.entries, { role: AssistantRole.USER, content: message }];
    this.asking = [...this.asking, threadId];
    try {
      const answer = await this.api.ask(threadId, message);
      if (this.threadId === threadId) {
        this.entries = [...this.entries, answer];
        this.focus = null;
      }
      await this.trying(() => this.refresh());
    } catch (error) {
      const failure = ChatApi.failure(error);
      if (this.threadId === threadId) this.entries = this.entries.map((entry, index) => (index === this.entries.length - 1 ? { ...entry, failure } : entry));
    } finally {
      this.asking = this.asking.filter((id) => id !== threadId);
    }
  }

  /** One answer to every change on the card. They go one after another: each is written into the same conversation. */
  protected async decideAll(group: ChangeGroup, decision: AssistantChangeDecision): Promise<void> {
    const threadId = this.threadId;
    const changes = group.changes.filter((change) => change.state === decision.from && (decision !== AssistantChangeDecision.RESTORE || change.undo));
    for (const change of changes) this.replace({ ...change, deciding: decision, refusal: undefined, moved: undefined });
    for (const change of changes) {
      const fields = group.ticked(change, this.unticked);
      const saving = decision === AssistantChangeDecision.SAVE;
      const next = await this.decide(threadId, change, saving && !fields.length ? AssistantChangeDecision.REFUSE : decision, saving ? fields : undefined);
      if (this.threadId === threadId) this.replace(next);
    }
    this.pages.forget();
  }

  private async decide(threadId: string, change: IChatChange, decision: AssistantChangeDecision, fields?: string[]): Promise<IChatChange> {
    try {
      return await this.api.decide(threadId, change, decision, fields);
    } catch (error: any) {
      return { ...change, refusal: error.message };
    }
  }

  @bound protected tick(placeId: string): void {
    const next = new Set(this.unticked);
    if (!next.delete(placeId)) next.add(placeId);
    this.unticked = next;
  }

  private replace(next: IChatChange): void {
    this.entries = this.entries.map((entry) => (
      entry.changes ? { ...entry, changes: entry.changes.map((change) => (change.id === next.id ? next : change)) } : entry
    ));
  }

  @bound protected askToRemove(threadId: string): void {
    this.removing = this.threads.find((thread) => thread.id === threadId) ?? null;
  }

  @bound protected keepThread(): void {
    this.removing = null;
  }

  @bound protected removeThread(): void {
    const thread = this.removing;
    this.removing = null;
    if (!thread) return;
    void this.trying(async () => {
      await this.api.remove(thread.id);
      this.threads = this.threads.filter((entry) => entry.id !== thread.id);
      if (thread.id === this.threadId) this.begin();
    });
  }
}
