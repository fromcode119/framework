import { KitCopy } from '@/app/kit/kit-copy';
import { KitDoc } from '@/app/kit/kit-doc';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { ChangeCard } from '@/components/ui/view/change-card.client';
import { ChatComposer } from '@/components/ui/view/chat-composer.client';
import { ChatFrame } from '@/components/ui/view/chat-frame.client';
import { ChatMessage } from '@/components/ui/view/chat-message.client';
import { ChatSuggestions } from '@/components/ui/view/chat-suggestions.client';
import { ChatText } from '@/components/ui/view/chat-text.client';
import { ChatThreadList } from '@/components/ui/view/chat-thread-list.client';
import { PagePane } from '@/components/ui/view/page-pane.client';

/** A conversation: its frame, its messages, and a change shown before it is made. */
export class ChatKit {
  static docs(): KitDoc[] {
    return [ChatKit.frame(), ChatKit.message(), ChatKit.card(), ChatKit.pane()];
  }

  private static t(key: string): string {
    return KitCopy.t(`docs.chat.${key}`);
  }

  private static nothing(): void {}

  private static frame(): KitDoc {
    const { t, nothing } = ChatKit;
    const side = <ChatThreadList items={[{ id: 'a', title: t('threadA'), note: t('today') }, { id: 'b', title: t('threadB'), note: t('yesterday') }]} activeId="a" onOpen={nothing} onRemove={nothing} removeLabel={t('remove')} />;
    const foot = <ChatComposer value="" onChange={nothing} onSend={nothing} placeholder={t('placeholder')} sendLabel={t('send')} onAttach={nothing} attachLabel={t('attach')} onPoint={nothing} pointLabel={t('point')} />;
    return {
      slug: 'chat-frame', name: 'ChatFrame', group: 'Layout', intro: t('frameIntro'),
      from: "import { ChatFrame, ChatThreadList, ChatComposer, ChatSuggestions } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('begun'), text: t('begunText'), demo: <div className="fc-kitdoc__chat"><ChatFrame side={side} sideOpen={false} foot={foot} threadKey="a"><ChatMessage mine><ChatText text={t('say')} /></ChatMessage><ChatMessage><ChatText text={t('answer')} /></ChatMessage></ChatFrame></div>, code: '<ChatFrame side={<ChatThreadList items={threads} activeId={id} onOpen={open} />} sideOpen={sideOpen} foot={<ChatComposer … />} threadKey={id}>\n  <ChatMessage mine><ChatText text={question} /></ChatMessage>\n  <ChatMessage><ChatText text={answer} /></ChatMessage>\n</ChatFrame>' },
        { title: t('notBegun'), text: t('notBegunText'), demo: <div className="fc-kitdoc__chat"><ChatFrame side={side} sideOpen={false} start={<h3 className="fc-chat__greeting">{t('greeting')}</h3>} foot={foot} under={<ChatSuggestions items={[t('ask1'), t('ask2')]} onPick={nothing} />} /></div>, code: '<ChatFrame side={…} sideOpen={false} start={<h1 className="fc-chat__greeting">{greeting}</h1>} foot={<ChatComposer … />} under={<ChatSuggestions items={ideas} onPick={ask} />} />' },
      ],
      options: [
        { name: 'side', type: 'ReactNode', does: t('optSide') }, { name: 'sideOpen', type: 'boolean', does: t('optSideOpen') },
        { name: 'pane', type: 'ReactNode', does: t('optPane') }, { name: 'paneOpen', type: 'boolean', does: t('optPaneOpen') },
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
    const { t, nothing } = ChatKit;
    const words = { beforeLabel: t('now'), afterLabel: t('willBe') };
    const strip = { id: 'a', number: 1, label: t('strip'), place: t('stripPlace') };
    const countdown = { id: 'b', number: 2, label: t('countdown'), place: t('countdownPlace') };
    const headline = { before: t('oldDate'), after: t('newDate') };
    const answers = <><Button variant={ButtonVariant.PRIMARY}>{t('save')}</Button><Button variant={ButtonVariant.SECONDARY}>{t('refuse')}</Button></>;
    return {
      slug: 'change-card', name: 'ChangeCard', group: 'Data', intro: t('cardIntro'),
      from: "import { ChangeCard } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('waiting'), text: t('headlineText'), demo: <ChangeCard {...words} headline={headline} rows={[{ ...strip, ticked: true }, { ...countdown, ticked: false }]} onTick={nothing} tickLabel={t('include')} onOpenRow={nothing} foot={answers} />, code: '<ChangeCard headline={{ before, after }} rows={[{ id, number: 1, label, place, ticked: true }]} onTick={tick} tickLabel="Include" onOpenRow={show} beforeLabel="Now" afterLabel="Will be" foot={buttons} />' },
        { title: t('valuesTitle'), text: t('valuesText'), demo: <ChangeCard {...words} title={t('changes')} rows={[{ ...strip, after: t('newDate') }, { ...countdown, label: t('phone'), before: t('phoneBefore'), after: t('phoneAfter'), quiet: true }]} />, code: '<ChangeCard title="Changes: 2" rows={[{ id, number: 1, label, after }, { id, number: 2, label, before, after, quiet: true }]} beforeLabel="Now" afterLabel="Will be" />' },
        { title: t('done'), demo: <ChangeCard {...words} done headline={headline} rows={[strip, countdown]} foot={<><p className="fc-change-card__state">{t('saved')}</p><Button variant={ButtonVariant.SECONDARY}>{t('restore')}</Button></>} />, code: '<ChangeCard done headline={{ before, after }} rows={rows} beforeLabel="Was" afterLabel="Now" foot={…} />' },
      ],
      options: [
        { name: 'headline', type: '{ before, after }', does: t('optHeadline') }, { name: 'title', type: 'ReactNode', does: t('optTitle') },
        { name: 'rows', type: 'IChangeCardRow[]', does: t('optRows') }, { name: 'onTick', type: '(id) => void', does: t('optOnTick') },
        { name: 'onOpenRow', type: '(id) => void', does: t('optOnOpenRow') }, { name: 'top', type: 'ReactNode', does: t('optTop') },
        { name: 'note', type: 'ReactNode', does: t('optNote') }, { name: 'foot', type: 'ReactNode', does: t('optFootCard') },
        { name: 'done', type: 'boolean', initial: 'false', does: t('optDone') },
      ],
    };
  }

  private static pane(): KitDoc {
    const { t, nothing } = ChatKit;
    return {
      slug: 'page-pane', name: 'PagePane', group: 'Layout', intro: t('paneIntro'),
      from: "import { PagePane } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('pane'), text: t('paneText'), demo: <div className="fc-kitdoc__chat"><PagePane title={t('paneTitle')} views={[{ id: 'now', label: t('now') }, { id: 'after', label: t('willBe') }]} active="after" onView={nothing} onPhone={nothing} phoneLabel={t('phoneView')} onOpen={nothing} openLabel={t('open')} /></div>, code: '<PagePane title={name} views={[{ id: "now", label: "Now" }, { id: "after", label: "Will be" }]} active={view} onView={choose} onOpen={open} openLabel="Open"><iframe … /></PagePane>' },
      ],
      options: [
        { name: 'title', type: 'ReactNode', does: t('optPaneTitle') }, { name: 'views', type: '{ id, label }[]', does: t('optViews') },
        { name: 'onPhone', type: '() => void', does: t('optOnPhone') }, { name: 'onOpen', type: '() => void', does: t('optOnOpen') },
        { name: 'onClose', type: '() => void', does: t('optOnClose') }, { name: 'hint', type: 'ReactNode', does: t('optHint') },
      ],
    };
  }
}
