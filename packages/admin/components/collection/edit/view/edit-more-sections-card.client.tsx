import { ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { RecordCard } from '@/components/ui/view/record-card.client';
import { CollectionEditRecordMore } from '@/components/collection/edit/view/collection-edit-record-more.client';
import { RecordMoreSheet } from '@/components/collection/edit/view/record-more-sheet.client';

/**
 * What else this record holds, at the foot of the record: one row per section with fields the page does
 * not draw, its name and how many there are.
 *
 * Choosing a row opens those fields in the drawer, exactly as Edit on a card does: the page does not
 * move, every field the row promised is there, and what can be changed is changed there.
 */
export class EditMoreSectionsCard extends PureReactor {
  @prop declare sections: Array<{ key: string; title: string; count: number; fields: any[] }>;
  /** The section the address names; '' when none. */
  @prop declare openKey: string;
  /** The sections the record draws. One named in the address opens for editing, so a link can say "edit this". */
  @prop declare drawn?: { key: string; title?: string; fields: any[] }[];
  @prop declare recordHref: string;
  @prop declare navigate?: (href: string) => void;
  /** What the drawer needs of the page: its form, its field renderer and its save. */
  @prop declare sheet: Record<string, any>;

  @bound private close(): void { this.navigate?.(this.recordHref); }

  /** A link made before kept several sections open, "a,b": its first one is opened. */
  private get opened(): { key: string; title?: string; fields: any[] } | undefined {
    const sections = this.sections || [];
    return sections.find((section) => section.key === this.openKey)
      || sections.find((section) => this.openKey.split(',').includes(section.key))
      || (this.drawn || []).find((section) => section.key === this.openKey);
  }

  render(): ReactNode {
    const sections = this.sections || [];
    if (!this.recordHref || !this.navigate) return null;
    const opened = this.opened;
    return (
      <>
        {sections.length ? <RecordCard title={AdminI18n.t('collection.edit.more')} className="fc-record-more">
          <div className="fc-record-card__rows">
            {sections.map((section) => (
              <button key={section.key} type="button" className="fc-record-more__row" aria-haspopup="dialog"
                onClick={() => this.navigate?.(CollectionEditRecordMore.hrefOpening(this.recordHref, [], section.key))}>
                <span className="fc-record-more__name">{section.title}</span>
                <span className="fc-record-more__count">
                  {AdminI18n.t(section.count === 1 ? 'collection.edit.moreOneField' : 'collection.edit.moreFields', { count: section.count })}
                </span>
                <FrameworkIcons.Right size={15} className="fc-record-more__go" />
              </button>
            ))}
          </div>
        </RecordCard> : null}
        {opened ? <RecordMoreSheet key={opened.key} {...(this.sheet as any)} section={opened} onClosed={this.close} /> : null}
      </>
    );
  }
}
