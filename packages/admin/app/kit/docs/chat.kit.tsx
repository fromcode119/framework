import { KitCopy } from '@/app/kit/kit-copy';
import { KitDoc } from '@/app/kit/kit-doc';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Badge } from '@/components/ui/view/badge.client';
import { Button } from '@/components/ui/view/button.client';
import { ChangeCard } from '@/components/ui/view/change-card.client';
import { ChatComposer } from '@/components/ui/view/chat-composer.client';
import { ChatFrame } from '@/components/ui/view/chat-frame.client';
import { ChatMessage } from '@/components/ui/view/chat-message.client';
import { ChatSuggestions } from '@/components/ui/view/chat-suggestions.client';
import { ChatText } from '@/components/ui/view/chat-text.client';
import { ChatThreadList } from '@/components/ui/view/chat-thread-list.client';

/** A conversation: its frame, its messages, and a change shown before it is made. */
export class ChatKit {
  static docs(): KitDoc[] {
    return [ChatKit.frame(), ChatKit.message(), ChatKit.card()];
  }

  private static t(key: string): string {
    return KitCopy.t(`docs.chat.${key}`);
  }

  private static nothing(): void {}

  private static frame(): KitDoc {
    const { t, nothing } = ChatKit;
    const side = <ChatThreadList items={[{ id: 'a', title: t('threadA'), note: t('today') }, { id: 'b', title: t('threadB'), note: t('yesterday') }]} activeId="a" onOpen={nothing} onRemove={nothing} removeLabel={t('remove')} />;
    const foot = <ChatComposer value="" onChange={nothing} onSend={nothing} placeholder={t('placeholder')} sendLabel={t('send')} onAttach={nothing} attachLabel={t('attach')} />;
    return {
      slug: 'chat-frame', name: 'ChatFrame', group: 'Layout', intro: t('frameIntro'),
      from: "import { ChatFrame, ChatThreadList, ChatComposer, ChatSuggestions } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('begun'), text: t('begunText'), demo: <div className="fc-kitdoc__chat"><ChatFrame side={side} sideOpen={false} foot={foot} threadKey="a"><ChatMessage mine><ChatText text={t('say')} /></ChatMessage><ChatMessage><ChatText text={t('answer')} /></ChatMessage></ChatFrame></div>, code: '<ChatFrame side={<ChatThreadList items={threads} activeId={id} onOpen={open} />} sideOpen={sideOpen} foot={<ChatComposer … />} threadKey={id}>\n  <ChatMessage mine><ChatText text={question} /></ChatMessage>\n  <ChatMessage><ChatText text={answer} /></ChatMessage>\n</ChatFrame>' },
        { title: t('notBegun'), text: t('notBegunText'), demo: <div className="fc-kitdoc__chat"><ChatFrame side={side} sideOpen={false} start={<h3 className="fc-chat__greeting">{t('greeting')}</h3>} foot={foot} under={<ChatSuggestions items={[t('ask1'), t('ask2')]} onPick={nothing} />} /></div>, code: '<ChatFrame side={…} sideOpen={false} start={<h1 className="fc-chat__greeting">{greeting}</h1>} foot={<ChatComposer … />} under={<ChatSuggestions items={ideas} onPick={ask} />} />' },
      ],
      options: [
        { name: 'side', type: 'ReactNode', does: t('optSide') }, { name: 'sideOpen', type: 'boolean', does: t('optSideOpen') },
        { name: 'head', type: 'ReactNode', does: t('optHead') }, { name: 'start', type: 'ReactNode', does: t('optStart') },
        { name: 'foot', type: 'ReactNode', does: t('optFoot') }, { name: 'under', type: 'ReactNode', does: t('optUnder') },
        { name: 'threadKey', type: 'string', does: t('optThread') },
      ],
    };
  }

  private static message(): KitDoc {
    const { t } = ChatKit;
    return {
      slug: 'chat-message', name: 'ChatMessage', group: 'Data', intro: t('messageIntro'),
      from: "import { ChatMessage, ChatText } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('both'), text: t('textIntro'), demo: <div className="fc-kitdoc__chat-column"><ChatMessage mine><ChatText text={t('say')} /></ChatMessage><ChatMessage><ChatText text={t('answer')} /></ChatMessage></div>, code: '<ChatMessage mine><ChatText text={question} /></ChatMessage>\n<ChatMessage><ChatText text={answer} /></ChatMessage>' },
        { title: t('pending'), demo: <ChatMessage pending>{t('working')}</ChatMessage>, code: '<ChatMessage pending>{working}</ChatMessage>' },
      ],
      options: [
        { name: 'mine', type: 'boolean', initial: 'false', does: t('optMine') }, { name: 'pending', type: 'boolean', initial: 'false', does: t('optPending') },
        { name: 'below', type: 'ReactNode', does: t('optBelow') },
      ],
    };
  }

  private static card(): KitDoc {
    const { t } = ChatKit;
    const rows = [{ label: t('hours'), before: t('before'), after: t('after') }];
    return {
      slug: 'change-card', name: 'ChangeCard', group: 'Data', intro: t('cardIntro'),
      from: "import { ChangeCard } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('waiting'), demo: <ChangeCard title={t('cardTitle')} badge={<Badge variant="info">{t('badge')}</Badge>} rows={rows} beforeLabel={t('now')} afterLabel={t('willBe')} foot={<><Button variant={ButtonVariant.SECONDARY}>{t('refuse')}</Button><Button variant={ButtonVariant.PRIMARY}>{t('save')}</Button></>} />, code: '<ChangeCard title="Contacts page" badge={<Badge variant="info">Waiting</Badge>} rows={[{ label, before, after }]} beforeLabel="Now" afterLabel="Will be" foot={buttons} />' },
        { title: t('newValue'), text: t('newValueText'), demo: <ChangeCard title={t('cardTitle')} rows={[{ label: t('hours'), after: t('after') }]} beforeLabel={t('now')} afterLabel={t('willBe')} />, code: '<ChangeCard title={title} rows={[{ label, after }]} beforeLabel="Now" afterLabel="Will be" />' },
        { title: t('quiet'), text: t('quietText'), demo: <ChangeCard quiet title={t('cardTitle')} badge={<Badge>{t('refused')}</Badge>} rows={rows} beforeLabel={t('now')} afterLabel={t('proposed')} />, code: '<ChangeCard quiet title={title} badge={<Badge>Refused</Badge>} rows={rows} … />' },
      ],
      options: [
        { name: 'title', type: 'ReactNode', does: t('optTitle') }, { name: 'badge', type: 'ReactNode', does: t('optBadge') },
        { name: 'rows', type: 'IChangeCardRow[]', does: t('optRows') }, { name: 'note', type: 'ReactNode', does: t('optNote') },
        { name: 'foot', type: 'ReactNode', does: t('optFootCard') }, { name: 'quiet', type: 'boolean', initial: 'false', does: t('optQuiet') },
      ],
    };
  }
}
