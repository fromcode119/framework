import { ReactNode } from 'react';
import { FrameworkIcons } from '@fromcode119/react';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { AssistantFailureReason } from '@ai/admin-assistant-runtime/enums/assistant-failure-reason.enum';
import { AssistantChatState } from '@ai/chat/assistant-chat-state';
import { ChatWords } from '@ai/chat/chat-words';
import { IChatChange } from '@ai/chat/interfaces/chat-change.interface';
import { IChatEntry } from '@ai/chat/interfaces/chat-entry.interface';
import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { AiText } from '@ai/i18n/ai-text';

/** The assistant's page: one chat, drawn from the console kit. */
export class AssistantChat extends AssistantChatState {
  /** Where a model is connected. */
  private static readonly CONNECT_PATH = '/settings/integrations?type=ai';
  private static readonly SUGGESTIONS = ['ai.suggestFind', 'ai.suggestChange', 'ai.suggestCheck', 'ai.suggestWrite'];
  private static readonly TONES = new Map([
    [AssistantChangeState.WAITING, 'info'], [AssistantChangeState.SAVED, 'success'], [AssistantChangeState.REFUSED, 'default'], [AssistantChangeState.RESTORED, 'default'],
  ]);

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
          foot={usable || begun ? this.renderComposer() : null}
          under={usable ? this.renderSuggestions() : null}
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

  private renderSide(): ReactNode {
    const { Button, ChatThreadList } = this.kit;
    return (
      <>
        <div><Button variant="ghost" href="/" icon={<FrameworkIcons.ArrowLeft size={15} />}>{AiText.t('ai.backToConsole')}</Button></div>
        <Button block variant="secondary" onClick={this.begin} icon={<FrameworkIcons.Plus size={15} />}>{AiText.t('ai.newChat')}</Button>
        <nav className="fc-chat__side-list" aria-label={AiText.t('ai.chats')}>
          <ChatThreadList
            items={this.threads.map((thread) => ({ id: thread.id, title: thread.title, note: ChatWords.when(thread.updatedAt) }))}
            activeId={this.threadId}
            onOpen={this.openThread}
            onRemove={this.askToRemove}
            removeLabel={AiText.t('ai.remove')}
            empty={this.ready ? AiText.t('ai.noChats') : undefined}
          />
        </nav>
      </>
    );
  }

  /** On a phone only: the way to the other conversations. */
  private renderHead(): ReactNode {
    const { Button } = this.kit;
    return (
      <>
        <Button variant="ghost" size="icon" aria-label={AiText.t('ai.chats')} onClick={this.showSide} icon={<FrameworkIcons.Menu size={18} />} />
        <span className="fc-chat__head-title">{this.threadTitle || AiText.t('ai.newChat')}</span>
        <Button variant="ghost" size="icon" aria-label={AiText.t('ai.newChat')} onClick={this.begin} icon={<FrameworkIcons.Plus size={18} />} />
      </>
    );
  }

  private renderStart(): ReactNode {
    const { Button } = this.kit;
    if (!this.ready) return <span />;
    if (this.connected) {
      return (
        <>
          <h1 className="fc-chat__greeting">{AiText.t('ai.greeting')}</h1>
          <p className="fc-chat__lead">{this.trouble || AiText.t('ai.lead')}</p>
        </>
      );
    }
    return (
      <>
        <h1 className="fc-chat__greeting">{AiText.t('ai.connectTitle')}</h1>
        <p className="fc-chat__lead">{this.trouble || AiText.t(this.canConnect ? 'ai.connectText' : 'ai.connectAsk')}</p>
        {this.canConnect ? <div className="fc-chat__start-action"><Button variant="primary" href={AssistantChat.CONNECT_PATH}>{AiText.t('ai.connect')}</Button></div> : null}
      </>
    );
  }

  private renderSuggestions(): ReactNode {
    return <this.kit.ChatSuggestions items={AssistantChat.SUGGESTIONS.map((key) => AiText.t(key))} onPick={this.suggest} />;
  }

  private renderComposer(): ReactNode {
    return (
      <>
        {this.trouble && this.entries.length ? <p className="fc-chat__trouble" role="status">{this.trouble}</p> : null}
        <this.kit.ChatComposer
          value={this.draft}
          onChange={this.write}
          onSend={this.send}
          busy={this.busy}
          maxLength={AssistantChat.MAX_LENGTH}
          placeholder={AiText.t('ai.placeholder')}
          sendLabel={AiText.t('ai.send')}
          onAttach={this.attach}
          attachLabel={AiText.t('ai.attach')}
          files={this.files}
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
    return <ChatMessage key={key} below={entry.changes?.length ? entry.changes.map((change) => this.renderChange(change)) : null}>{entry.content ? text : null}</ChatMessage>;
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

  private renderChange(change: IChatChange): ReactNode {
    const { Badge, ChangeCard } = this.kit;
    const { preview } = change.action;
    if (!preview) return null;
    const taken = change.state === AssistantChangeState.REFUSED || change.state === AssistantChangeState.RESTORED;
    const note = change.refusal ? AiText.t('ai.changeRefused', { detail: change.refusal }) : change.moved ? AiText.t('ai.changeMoved') : null;
    return (
      <ChangeCard
        key={change.id}
        title={preview.title}
        badge={<Badge variant={AssistantChat.TONES.get(change.state)}>{AiText.t(`ai.state.${change.state.value}`)}</Badge>}
        rows={preview.rows.map((row) => {
          const raw = ChatWords.differOnlyInTags(row.before, row.after);
          const say = (value: unknown) => (raw ? String(value) : ChatWords.value(value));
          return { label: row.label, before: row.before === null ? undefined : say(row.before), after: say(row.after) };
        })}
        beforeLabel={AiText.t(change.state === AssistantChangeState.SAVED ? 'ai.was' : 'ai.now')}
        afterLabel={AiText.t(change.state === AssistantChangeState.SAVED ? 'ai.now' : taken ? 'ai.proposed' : 'ai.willBe')}
        note={note}
        quiet={taken}
        foot={this.renderChangeFoot(change)}
      />
    );
  }

  private renderChangeFoot(change: IChatChange): ReactNode {
    const { Button } = this.kit;
    const { target } = change.action.preview!;
    const answer = (decision: AssistantChangeDecision, variant: string) => (
      <Button
        variant={variant}
        disabled={Boolean(change.deciding) && change.deciding !== decision}
        isLoading={change.deciding === decision}
        onClick={() => { void this.decide(change, decision); }}
      >
        {AiText.t(`ai.decision.${decision.value}`)}
      </Button>
    );
    const open = target ? <Button variant="ghost" href={target.path}>{AiText.t('ai.openRecord')}</Button> : null;
    if (change.state === AssistantChangeState.WAITING) return <>{open}{answer(AssistantChangeDecision.REFUSE, 'secondary')}{answer(AssistantChangeDecision.SAVE, 'primary')}</>;
    if (change.state === AssistantChangeState.SAVED && change.undo) return <>{answer(AssistantChangeDecision.RESTORE, 'secondary')}{open}</>;
    return open;
  }
}
