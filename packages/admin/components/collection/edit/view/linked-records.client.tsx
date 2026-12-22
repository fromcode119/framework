import { ReactNode } from 'react';
import { ThemeMode } from '@fromcode119/core/client';
import { bound, prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { CollectionRecordLinksDeclaration } from '@/components/collection/edit/collection-record-links-declaration';
import { CollectionRecordLinksPanel } from '@/components/collection/edit/collection-record-links-panel.client';
import { RecordPanels } from '@/components/record-panel/record-panels';

/**
 * The records linked to one record, for a plugin that draws that record on a page of its own. The same card
 * the standard record page shows; the plugin names its record and the keys it is known by.
 */
export class LinkedRecords extends AdminComponent {
  /** As in `admin.recordLinks.kind`. */
  @prop declare kind: string;
  @prop declare recordId: string;
  /** Correlation keys and their values; the empty ones are left out. */
  @prop declare keys: Record<string, unknown>;
  @prop declare title: string;
  @prop declare emptyHint?: string;

  private static readonly NOTHING_PLACED: string[] = [];

  @bound private open(href: string): void {
    RecordPanels.shared.follow(href, (address) => this.router.push(address));
  }

  render(): ReactNode {
    const { kind, keys, title, emptyHint } = this;
    const names = Object.fromEntries(Object.keys(keys || {}).map((name) => [name, name]));
    const links = CollectionRecordLinksDeclaration.of({ admin: { recordLinks: { kind, keys: names, title, emptyHint } } }, keys || {}, this.recordId);
    return links ? <CollectionRecordLinksPanel links={links} placedTerms={LinkedRecords.NOTHING_PLACED} theme={ThemeMode.LIGHT} navigate={this.open} /> : null;
  }
}
