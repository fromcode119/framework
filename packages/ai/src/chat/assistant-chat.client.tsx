import { ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { AssistantFailureReason } from '@ai/admin-assistant-runtime/enums/assistant-failure-reason.enum';
import { AssistantChatState } from '@ai/chat/assistant-chat-state';
import { ChangeGroup } from '@ai/chat/change-group';
import { ChangeGroupCard } from '@ai/chat/change-group-card.client';
import { ChatWords } from '@ai/chat/chat-words';
import { IChatEntry } from '@ai/chat/interfaces/chat-entry.interface';
import { IPaneSubject } from '@ai/chat/interfaces/pane-subject.interface';
import { IPointedPlace } from '@ai/chat/interfaces/pointed-place.interface';
import { ChatPane } from '@ai/chat/pane/chat-pane.client';
import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { AiText } from '@ai/i18n/ai-text';

/** The assistant's page: the chat, and beside it what the chat is about. */
export class AssistantChat extends AssistantChatState {
  /** Where a model is connected. */
  private static readonly CONNECT_PATH = '/settings/integrations?type=ai';
  private static readonly SUGGESTIONS = ['ai.suggestCheck', 'ai.suggestFind', 'ai.suggestWrite', 'ai.suggestSettings'];
  /** The same width at which the kit's frame stops showing two halves. */
  private static readonly NARROW = '(max-width: 1000px)';

  @state private narrow = window.matchMedia(AssistantChat.NARROW).matches;
  @state private paneOpen = false;
  @state private picking = false;
  /** The site answered with no page at all, so only the console's own screens can stand beside the chat. */
  @state private siteless = false;
  private readonly width = window.matchMedia(AssistantChat.NARROW);

  componentDidMount(): void {
    super.componentDidMount();
    this.width.addEventListener('change', this.resized);
  }

  componentWillUnmount(): void {
    this.width.removeEventListener('change', this.resized);
  }

  @bound private resized(): void {
    this.narrow = this.width.matches;
    this.paneOpen = false;
  }

  render(): ReactNode {
    const { ChatFrame, ConfirmDialog } = this.kit;
    const begun = this.entries.length > 0;
    const usable = this.ready && this.connected;
    return (
      <>
        <ChatFrame
          side={this.renderSide()}
          sideOpen={this.sideOpen}
          head={this.renderHead()}
          threadKey={this.threadId}
          start={begun ? undefined : this.renderStart()}
          foot={(usable || begun) && !this.sideOpen ? this.renderComposer() : null}
          under={usable && !this.sideOpen ? this.renderSuggestions() : null}
          pane={this.renderPane()}
          paneOpen={this.paneOpen}
        >
          {this.entries.map((entry, index) => this.renderEntry(entry, index))}
          {this.busy ? <this.kit.ChatMessage pending>{AiText.t('ai.working')}</this.kit.ChatMessage> : null}
        </ChatFrame>
        <ConfirmDialog
          isOpen={this.removing !== null}
          onClose={this.keepThread}
          onConfirm={this.removeThread}
          title={AiText.t('ai.removeTitle')}
          description={AiText.t('ai.removeText', { title: this.removing?.title })}
          confirmLabel={AiText.t('ai.remove')}
          cancelLabel={AiText.t('ai.cancel')}
        />
      </>
    );
  }

  private renderHead(): ReactNode {
    const { Button } = this.kit;
    const word = (key: string) => <span className="fc-chat__word">{AiText.t(key)}</span>;
    return (
      <>
        <Button variant="ghost" href="/" aria-label={AiText.t('ai.backToConsole')} icon={<FrameworkIcons.ArrowLeft size={20} />}>{word('ai.backToConsole')}</Button>
        <i />
        <Button variant="ghost" aria-pressed={this.sideOpen} onClick={this.toggleSide} icon={<FrameworkIcons.Menu size={20} />}>{AiText.t('ai.chats')}</Button>
        <Button variant="ghost" aria-label={AiText.t('ai.newChat')} onClick={this.begin} icon={<FrameworkIcons.Plus size={20} />}>{word('ai.new')}</Button>
      </>
    );
  }

  private renderSide(): ReactNode {
    return (
      <nav aria-label={AiText.t('ai.chats')}>
        <this.kit.ChatThreadList
          items={this.threads.map((thread) => ({ id: thread.id, title: thread.title, note: ChatWords.when(thread.updatedAt) }))}
          activeId={this.threadId}
          onOpen={this.openThread}
          onRemove={this.askToRemove}
          removeLabel={AiText.t('ai.remove')}
          empty={this.ready ? AiText.t('ai.noChats') : undefined}
        />
      </nav>
    );
  }

  private renderStart(): ReactNode {
    const { Button } = this.kit;
    if (!this.ready) return <span />;
    const lead = this.trouble || (this.connected ? '' : AiText.t(this.canConnect ? 'ai.connectText' : 'ai.connectAsk'));
    return (
      <>
        <h1 className="fc-chat__greeting">{AiText.t(this.connected ? 'ai.greeting' : 'ai.connectTitle')}</h1>
        {lead ? <p className="fc-chat__lead">{lead}</p> : null}
        {!this.connected && this.canConnect ? <div className="fc-chat__start-action"><Button variant="primary" href={AssistantChat.CONNECT_PATH}>{AiText.t('ai.connect')}</Button></div> : null}
      </>
    );
  }

  private renderSuggestions(): ReactNode {
    return <this.kit.ChatSuggestions items={AssistantChat.SUGGESTIONS.map((key) => AiText.t(key))} onPick={this.suggest} />;
  }

  private renderComposer(): ReactNode {
    const things = [...this.files, ...this.pointed.map(({ id, text }) => ({ id, name: AiText.t('ai.quoted', { text }) }))];
    return (
      <>
        {this.trouble && this.entries.length ? <p className="fc-chat__trouble" role="status">{this.trouble}</p> : null}
        <this.kit.ChatComposer
          value={this.draft}
          onChange={this.write}
          onSend={this.send}
          busy={this.busy}
          maxLength={AssistantChat.MAX_LENGTH}
          placeholder={AiText.t(this.entries.length ? 'ai.placeholderMore' : 'ai.placeholder')}
          sendLabel={AiText.t('ai.send')}
          onAttach={this.attach}
          attachLabel={AiText.t('ai.attach')}
          onPoint={this.subject ? this.togglePicking : undefined}
          pointLabel={AiText.t('ai.point')}
          pointing={this.picking}
          files={things}
          onRemoveFile={this.detach}
          removeFileLabel={AiText.t('ai.detach')}
        />
      </>
    );
  }

  private renderEntry(entry: IChatEntry, index: number): ReactNode {
    const { ChatMessage, ChatText } = this.kit;
    const key = `${this.threadId}-${index}`;
    const text = <ChatText text={entry.content} />;
    if (entry.role === AssistantRole.USER) return <ChatMessage key={key} mine below={entry.failure ? this.renderFailure(entry) : null}>{text}</ChatMessage>;
    return <ChatMessage key={key} below={entry.changes?.length ? this.renderChanges(entry, index) : this.renderLook(index)}>{entry.content ? text : null}</ChatMessage>;
  }

  /** On a narrow screen: the way to what an answer with nothing to save is about. */
  private renderLook(index: number): ReactNode {
    return this.narrow && index === this.subjectAt ? <div className="fc-chat__look">{this.pane({ onExpand: this.openPane })}</div> : null;
  }

  private renderChanges(entry: IChatEntry, index: number): ReactNode {
    const group = new ChangeGroup(entry.changes!);
    if (!group.places.length) return null;
    return (
      <ChangeGroupCard
        kit={this.kit}
        host={this.host}
        group={group}
        unticked={this.unticked}
        onTick={this.tick}
        onShow={(number: number) => this.showPlace(index, number)}
        onDecide={this.answer}
        top={this.narrow && index === this.subjectAt ? this.pane({ onExpand: this.openPane }) : null}
      />
    );
  }

  @bound private answer(group: ChangeGroup, decision: AssistantChangeDecision): void {
    void this.decideAll(group, decision);
  }

  private showPlace(entry: number, number: number): void {
    this.focus = { entry, number, at: Date.now() };
    if (this.narrow) this.paneOpen = true;
  }

  /** Why there is no answer, in the person's words, with what puts it right beside asking again. */
  private renderFailure(entry: IChatEntry): ReactNode {
    const { Button } = this.kit;
    const { reason, detail } = entry.failure!;
    const inSettings = this.canConnect && ![AssistantFailureReason.BUSY, AssistantFailureReason.OTHER].includes(reason);
    return (
      <div className="fc-chat__failure" role="status">
        <p>{AiText.t(`ai.failure.${reason.value}`, { detail })}</p>
        <div>
          {inSettings ? <Button variant="ghost" href={AssistantChat.CONNECT_PATH}>{AiText.t('ai.openSettings')}</Button> : null}
          <Button variant="secondary" onClick={this.askAgain}>{AiText.t('ai.askAgain')}</Button>
        </div>
      </div>
    );
  }

  /** The answer the other half of the screen is about: the one asked to be shown, else the last that is about something. */
  private get subjectAt(): number {
    if (this.focus) return this.focus.entry;
    for (let index = this.entries.length - 1; index >= 0; index -= 1) {
      if (this.entries[index].screen || this.entries[index].changes?.length) return index;
    }
    return -1;
  }

  private get subject(): IPaneSubject | null {
    const at = this.subjectAt;
    const entry = this.entries[at];
    const key = `${this.threadId} ${at}`;
    const changed = entry?.changes?.length ? new ChangeGroup(entry.changes).subject(key, this.focus ?? undefined) : null;
    const subject = changed ?? { key, screen: entry?.screen, places: [], done: false };
    return this.siteless && !subject.screen ? null : subject;
  }

  private renderPane(): ReactNode {
    if (!this.ready || (this.narrow && !this.paneOpen)) return null;
    return this.pane(this.narrow ? { onClose: this.closePane } : {});
  }

  private pane(more: { onClose?: () => void; onExpand?: () => void }): ReactNode {
    const { subject } = this;
    if (!subject) return null;
    return (
      <ChatPane
        kit={this.kit}
        host={this.host}
        pages={this.pages}
        subject={subject}
        picking={this.picking}
        onPoint={this.point}
        onCancelPick={this.togglePicking}
        onNothing={this.noSite}
        {...more}
      />
    );
  }

  @bound private noSite(): void {
    this.siteless = true;
    this.paneOpen = false;
    this.picking = false;
  }

  @bound private openPane(): void {
    this.paneOpen = true;
  }

  @bound private closePane(): void {
    this.paneOpen = false;
    this.picking = false;
  }

  /** On a narrow screen the page comes over the chat for as long as a place on it is being chosen. */
  @bound private togglePicking(): void {
    this.picking = !this.picking;
    if (this.narrow) this.paneOpen = this.picking;
  }

  @bound private point(place: Omit<IPointedPlace, 'id'>): void {
    this.pointed = [...this.pointed, { ...place, id: crypto.randomUUID() }];
    this.picking = false;
    this.paneOpen = false;
  }
}
