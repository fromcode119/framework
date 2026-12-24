import { ReactNode } from 'react';
import { Reactor, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AiText } from '@ai/i18n/ai-text';
import { IChatHost } from '@ai/chat/interfaces/chat-host.interface';
import { IChatKit } from '@ai/chat/interfaces/chat-kit.interface';
import { IPaneSubject } from '@ai/chat/interfaces/pane-subject.interface';
import { IPagePlace } from '@ai/chat/interfaces/page-place.interface';
import { IPointedPlace } from '@ai/chat/interfaces/pointed-place.interface';
import { IShownPage } from '@ai/chat/interfaces/shown-page.interface';
import { ConsoleFrame } from '@ai/chat/pane/console-frame.client';
import { SiteFrame } from '@ai/chat/pane/site-frame.client';
import { PageText } from '@ai/chat/site/page-text';
import { SitePages } from '@ai/chat/site/site-pages';

/**
 * What the conversation is about, beside it: the site's page when the change can be seen there, otherwise the
 * record, the list or the settings in the console.
 */
export class ChatPane extends Reactor {
  /** How long the site may still answer with the page it had before a save. */
  private static readonly SETTLE_MS = 1500;
  private static readonly NOW = 'now';
  private static readonly AFTER = 'after';

  @prop declare kit: IChatKit;
  @prop declare host: IChatHost;
  @prop declare pages: SitePages;
  @prop declare subject: IPaneSubject;
  @prop declare picking: boolean;
  @prop declare onPoint: (place: Omit<IPointedPlace, 'id'>) => void;
  @prop declare onCancelPick: () => void;
  /** The site has no page to show and the talk is about nothing else. */
  @prop declare onNothing: () => void;
  @prop declare onClose?: () => void;
  /** Only a piece of the page across the top of a card, and the way to the whole of it. */
  @prop declare onExpand?: () => void;

  @state private page: IShownPage | null = null;
  @state private consolePath = '';
  @state private shownKey = '';
  @state private viewed = ChatPane.AFTER;
  @state private phone = false;
  @state private trouble = '';
  /** A link on the page was followed, so it is no longer the record's own. */
  @state private wandered = false;
  private turn = 0;

  componentDidMount(): void {
    void this.load();
  }

  componentWillUnmount(): void {
    this.turn += 1;
  }

  componentDidUpdate(previous: { subject: IPaneSubject }): void {
    if (previous.subject.key !== this.subject.key) void this.load();
  }

  private get places(): IPagePlace[] {
    const { places, done } = this.subject;
    return done ? places.map((place) => ({ ...place, pairs: place.pairs.map(({ before, after }) => ({ before: after, after: before })) })) : places;
  }

  private async load(): Promise<void> {
    this.turn += 1;
    const turn = this.turn;
    const { subject } = this;
    let page = await this.find(subject);
    if (turn === this.turn && subject.done && subject.places.length && page && !this.stands(page)) {
      await new Promise((resolve) => { window.setTimeout(resolve, ChatPane.SETTLE_MS); });
      this.pages.forget();
      page = await this.find(subject);
    }
    if (turn !== this.turn) return;
    const onSite = page && (!subject.places.length || this.stands(page));
    if (!page && !subject.screen) this.onNothing();
    this.viewed = ChatPane.AFTER;
    this.trouble = '';
    this.wandered = false;
    this.page = onSite || !subject.screen ? page : null;
    this.consolePath = this.page ? '' : subject.screen?.path ?? '';
    this.shownKey = subject.key;
  }

  /** A record's own page; the home page for the talk in general, and for a setting that may show on it. */
  private async find({ screen, places }: IPaneSubject): Promise<IShownPage | null> {
    try {
      if (screen?.collectionSlug && screen.id !== undefined) return await this.pages.record(screen);
      return !screen || (!screen.collectionSlug && places.length) ? await this.pages.at('/') : null;
    } catch {
      // Without a picture of the site the record itself is shown.
      return null;
    }
  }

  private stands(page: IShownPage): boolean {
    return new PageText(new DOMParser().parseFromString(page.html, 'text/html'), this.places).places.size > 0;
  }

  @bound private go(path: string): void {
    this.turn += 1;
    const turn = this.turn;
    void this.pages.at(path).catch(() => null).then((page) => {
      if (!page || turn !== this.turn) return;
      this.wandered = true;
      this.page = page;
    });
  }

  @bound private look(view: string): void {
    this.viewed = view;
  }

  @bound private togglePhone(): void {
    this.phone = !this.phone;
  }

  @bound private open(): void {
    if (this.page) void this.host.openSite(this.page.url).catch((error) => { this.trouble = AiText.t('ai.trouble', { detail: error.message }); });
    else window.open(this.host.consoleUrl(this.consolePath), '_blank', 'noopener');
  }

  @bound private picked(text: string): void {
    this.onPoint({ text, page: this.title, path: this.page?.path ?? this.consolePath });
  }

  private get title(): string {
    if (this.page) return (!this.wandered && this.subject.screen && this.subject.name) || this.page.title;
    return this.subject.name || this.host.collectionName(this.subject.screen?.collectionSlug ?? '') || AiText.t('ai.inConsole');
  }

  render(): ReactNode {
    const { PagePane } = this.kit;
    if (this.onExpand) return this.renderPiece();
    const ready = Boolean(this.shownKey);
    const compares = this.page && !this.subject.done && this.subject.places.length > 0;
    return (
      <PagePane
        title={ready ? this.title : ''}
        views={compares ? [{ id: ChatPane.NOW, label: AiText.t('ai.now') }, { id: ChatPane.AFTER, label: AiText.t('ai.willBe') }] : undefined}
        active={this.viewed}
        onView={this.look}
        phone={Boolean(this.page) && this.phone}
        onPhone={this.page ? this.togglePhone : undefined}
        phoneLabel={AiText.t('ai.phoneView')}
        onOpen={ready ? this.open : undefined}
        openLabel={AiText.t('ai.openRecord')}
        onClose={this.onClose}
        closeLabel={AiText.t('ai.backToChat')}
        hint={this.picking ? AiText.t('ai.pointHint') : this.trouble || undefined}
      >
        {this.renderPage(false)}
      </PagePane>
    );
  }

  private renderPage(still: boolean): ReactNode {
    const { subject, picking, onCancelPick } = this;
    if (this.page) {
      return (
        <SiteFrame
          key={`${this.shownKey} ${this.page.url} ${this.phone}`}
          page={this.page}
          places={this.places}
          after={!subject.done && this.viewed === ChatPane.AFTER}
          done={subject.done}
          phone={this.phone}
          focus={subject.focus}
          picking={picking && !still}
          onPick={this.picked}
          onCancelPick={onCancelPick}
          onGo={this.go}
          still={still}
        />
      );
    }
    if (!this.consolePath) return null;
    return (
      <ConsoleFrame
        key={this.shownKey}
        url={this.host.consoleUrl(this.consolePath)}
        name={this.host.frameName}
        title={this.title}
        places={subject.places}
        focus={subject.focus}
        picking={picking}
        onPick={this.picked}
        onCancelPick={onCancelPick}
      />
    );
  }

  private renderPiece(): ReactNode {
    const { Button } = this.kit;
    if (!this.shownKey) return null;
    if (!this.page) return <Button variant="ghost" className="fc-page-piece__link" onClick={this.onExpand}>{AiText.t('ai.look')}<FrameworkIcons.ArrowRight size={20} /></Button>;
    return (
      <div className="fc-page-piece">
        {this.renderPage(true)}
        <button type="button" className="fc-page-piece__open" aria-label={AiText.t('ai.look')} onClick={this.onExpand}><FrameworkIcons.ArrowRight size={20} /></button>
      </div>
    );
  }
}
