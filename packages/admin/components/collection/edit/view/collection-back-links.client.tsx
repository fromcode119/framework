import { ReactNode } from 'react';
import { bound, prop, state, watch } from '@fromcode119/react-class-components';
import { IRecordsHubItem } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { RecordCard } from '@/components/ui/view/record-card.client';
import { CollectionKeyUtils } from '@/components/collection/collection-key-utils';
import { CollectionListUtils } from '@/components/collection/list/utils';
import { RecordPartRow } from '@/components/collection/edit/view/record-part-row.client';
import { RecordPartActionButton } from '@/components/collection/edit/view/record-part-action-button.client';
import { CollectionBackLinksSource } from '@/components/collection/edit/view/collection-back-links-source.client';
import { CollectionEditDerivations } from '@/components/collection/edit/view/collection-edit-derivations.client';
import { CollectionEditStartingValues } from '@/components/collection/edit/view/collection-edit-starting-values.client';
import { IBackLink } from '@/components/collection/edit/interfaces/back-link.interface';
import { IBackLinkAnswer } from '@/components/collection/edit/interfaces/back-link-answer.interface';

/**
 * The records that point at this one — the lessons of a course, the answers sent through a form, the
 * people waiting for a product — one line per collection in one card, without opening its list to look.
 *
 * A collection asks for it on the relationship field itself (`admin.backlink`), so it names nothing it
 * does not already name in `relationTo`, and a link drawn some other way is not drawn twice.
 *
 * A record that IS a person (`admin.personField` names its email) also gets what names that email: a
 * collection marks such a field `admin.personEmail`, and neither side knows the other.
 */
export class CollectionBackLinks extends AdminComponent {
  @prop declare collection: any;
  @prop declare recordId: string;
  /** The email of the person this record is; empty when it is not one. */
  @prop declare email?: string;
  @prop declare navigate: (href: string) => void;
  /** How many times the record was read again after a write: these are asked for again with it. */
  @prop declare reads?: number;
  /** Set inside another card: only the lines are drawn, and this hears how many there are. */
  @prop declare onShown?: (count: number) => void;

  @state private answers: IBackLinkAnswer[] = [];

  private asked = '';
  private reported = 0;
  private alive = false;

  componentDidMount(): void {
    this.alive = true;
    this.onUnmount(() => { this.alive = false; });
    void this.load();
  }

  // The list of collections can arrive after the page does.
  componentDidUpdate(): void {
    void this.load();
    const count = this.shown.length;
    if (count === this.reported) return;
    this.reported = count;
    this.onShown?.(count);
  }

  @watch('recordId')
  protected onRecordChanged(): void { this.answers = []; }

  private get links(): IBackLink[] {
    const collections = this.collections || [];
    const target = String(this.collection?.slug || '');
    const email = String(this.email || '').trim();
    return collections.flatMap((child: any) => {
      const pointing = (child?.fields || []).filter((field: any) => field?.admin?.backlink && !field?.hasMany
        && CollectionKeyUtils.resolveSourceSlugs(field.relationTo, collections).includes(target))
        .map((field: any) => ({ field, value: this.recordId, addable: true }));
      const naming = email && child?.slug !== target
        ? (child?.fields || []).filter((field: any) => field?.admin?.personEmail).map((field: any) => ({ field, value: email, addable: false }))
        : [];
      const all = [...pointing, ...naming];
      // Two links from the same collection are told apart by what each field is called.
      return all.map((link) => ({ collection: child, named: all.length > 1, ...link }));
    });
  }

  private async load(): Promise<void> {
    const links = this.links;
    const key = links.map((link) => `${link.collection.slug}.${link.field.name}=${link.value}`).join() + `#${this.reads ?? 0}`;
    if (key === this.asked) return;
    this.asked = key;
    const answers = await Promise.all(links.map((link) => CollectionBackLinksSource.load(link)));
    if (this.alive && key === this.asked) this.answers = answers.filter((answer): answer is IBackLinkAnswer => Boolean(answer));
  }

  private listHref(link: IBackLink): string {
    return `/${link.collection.pluginSlug}/${link.collection.shortSlug || link.collection.slug}`;
  }

  private heading(link: IBackLink): string {
    const name = CollectionListUtils.resolveCollectionLabel(link.collection, link.collection.slug);
    return link.named ? `${name} · ${link.field.label || link.field.name}` : name;
  }

  private toItem(link: IBackLink, doc: any): IRecordsHubItem {
    const titleField = String(link.collection.admin?.useAsTitle || '');
    const own = titleField ? doc?.[titleField] : '';
    const title = (typeof own === 'string' || typeof own === 'number' ? String(own).trim() : '')
      || CollectionListUtils.resolveRelationDisplayLabel(doc) || `#${doc?.id}`;
    const status = (link.collection.fields || []).find((field: any) => field.name === 'status');
    return {
      id: String(doc?.id),
      title,
      kind: link.collection.slug,
      group: '',
      status: status && doc?.status ? CollectionEditDerivations.optionLabel(status, doc.status) : undefined,
      date: doc?.createdAt || undefined,
      href: `${this.listHref(link)}/${doc?.id}`,
      icon: link.collection.admin?.icon,
    } as IRecordsHubItem;
  }

  /** Null when a row is not added by hand: the runtime writes these. */
  private addAction(link: IBackLink): { id: string; label: string; href: string; icon: string } | null {
    if (!link.addable || link.collection.admin?.disableCreate) return null;
    const href = `${this.listHref(link)}/new?${CollectionEditStartingValues.PREFIX}${link.field.name}=${encodeURIComponent(link.value)}`;
    return { id: 'add', label: AdminI18n.t('collection.edit.backLinks.add'), href, icon: 'Plus' };
  }

  @bound private open(item: IRecordsHubItem): void { this.navigate(String(item.href)); }
  @bound private follow(href: string): void { this.navigate(href); }

  private renderLink(answer: IBackLinkAnswer): ReactNode {
    const { link, docs, total, failed } = answer;
    const add = this.addAction(link);
    const all = total > CollectionBackLinksSource.SHOWN ? {
      id: 'all', label: `${AdminI18n.t('collection.edit.backLinks.all')} (${total})`,
      href: `${this.listHref(link)}?filter.${link.field.name}=${encodeURIComponent(link.value)}`, icon: 'ArrowRight',
    } : null;
    return (
      <div key={`${link.collection.slug}.${link.field.name}`} className="fc-record-part__group">
        <span className="fc-record-part__heading">{this.heading(link)}</span>
        <div className={docs.length && (add || all) ? 'fc-record-part__items fc-record-part__items--acted' : 'fc-record-part__items'}>
          {docs.map((doc) => <RecordPartRow key={doc.id} item={this.toItem(link, doc)} onOpen={this.open} onDownload={this.open} />)}
          {failed || !docs.length || add || all ? <div className="fc-record-part__more">
            {failed || !docs.length ? <span className="fc-record-part__empty-text">{failed || AdminI18n.t('collection.edit.backLinks.empty')}</span> : null}
            {all ? <RecordPartActionButton action={all} onOpen={this.follow} /> : null}
            {add ? <RecordPartActionButton action={add} onOpen={this.follow} /> : null}
          </div> : null}
        </div>
      </div>
    );
  }

  /** A line with nothing on it and nothing to do is left out. */
  private get shown(): IBackLinkAnswer[] {
    return this.answers.filter((answer) => answer.docs.length || answer.failed || this.addAction(answer.link));
  }

  render(): ReactNode {
    const shown = this.shown;
    if (this.onShown) return <>{shown.map((answer) => this.renderLink(answer))}</>;
    // A page with no line has no card.
    if (!shown.length) return null;
    return (
      <RecordCard title={AdminI18n.t('collection.edit.backLinks.title')}>
        <div className="fc-record-part">{shown.map((answer) => this.renderLink(answer))}</div>
      </RecordCard>
    );
  }
}
