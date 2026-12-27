import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { RecordPanelAddress } from '@/components/record-panel/record-panel-address';
import { RecordPanels } from '@/components/record-panel/record-panels';
import { RecordPanelSheet } from '@/components/record-panel/view/record-panel-sheet.client';
import { IRecordPanelEntry } from '@/components/record-panel/interfaces/record-panel-entry.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The records open over the page, one drawer each, the last on top. Those under it stay as they were, so
 * going back finds what was typed.
 *
 * It owns the address: opening, going back, closing, and what a page inside the panel asks of the router.
 */
export class RecordPanelStack extends AdminComponent {
  @prop declare search: string;

  /** What to do once the operator agrees to lose what they typed. */
  @state private asked: (() => void) | null = null;

  /** By record address: whether that page holds something unsaved. */
  private readonly guards = new Map<string, () => boolean>();

  componentDidMount(): void {
    RecordPanels.shared.attach(this.open);
    this.onUnmount(() => { RecordPanels.shared.attach(null); RecordPanels.shared.top = null; });
    // Before the drawers' own listeners: a section open inside the record closes first, by itself.
    this.listen(document, 'keydown', this.onKeyDown, { capture: true });
    RecordPanels.shared.top = this.entries.at(-1)?.path ?? null;
  }

  componentDidUpdate(): void {
    RecordPanels.shared.top = this.entries.at(-1)?.path ?? null;
  }

  private get entries(): IRecordPanelEntry[] {
    return RecordPanelAddress.read(this.search, this.collections);
  }

  private go(hrefs: string[], replace = false): void {
    const address = RecordPanelAddress.withOpen(this.pathname, this.search, hrefs);
    if (replace) this.router.replace(address, { scroll: false }); else this.router.push(address, { scroll: false });
  }

  @bound private open(href: string): boolean {
    const entry = RecordPanelAddress.entry(href, this.collections);
    if (!entry) return false;
    const entries = this.entries;
    // The page itself, or a record already open under this one: go to it, never a second copy of it.
    if (entry.path === this.pathname) { this.leaveTo([], entries); return true; }
    const at = entries.findIndex((open) => open.path === entry.path);
    if (at >= 0) { this.leaveTo(entries.slice(0, at + 1).map((open) => open.href), entries.slice(at + 1)); return true; }
    this.go([...entries.map((open) => open.href), href]);
    return true;
  }

  /** Closes `closing`, asking first when one of them holds something unsaved. */
  private leaveTo(hrefs: string[], closing: IRecordPanelEntry[]): void {
    const leave = () => { closing.forEach((entry) => this.guards.delete(entry.path)); this.go(hrefs, true); };
    if (closing.some((entry) => this.guards.get(entry.path)?.())) this.asked = leave; else leave();
  }

  @bound private back(): void {
    const entries = this.entries;
    this.leaveTo(entries.slice(0, -1).map((entry) => entry.href), entries.slice(-1));
  }

  @bound private close(): void {
    this.leaveTo([], this.entries);
  }

  @bound private onKeyDown(event: Event): void {
    if ((event as KeyboardEvent).key !== 'Escape' || event.defaultPrevented || !this.entries.length || this.asked) return;
    if (document.querySelector('.fc-sheet:not(.fc-sheet--record), .fc-dialog, .fc-focus, .fc-palette, .fc-dropdown__panel, [role="menu"], [role="listbox"]')) return;
    this.back();
  }

  /** A page in the panel navigates: to another record, back to its list, or to itself with another query. */
  private navigate(from: IRecordPanelEntry, href: string, replace: boolean): void {
    const entries = this.entries;
    const under = entries.slice(0, entries.findIndex((entry) => entry.path === from.path)).map((entry) => entry.href);
    const path = String(href).split('?')[0];
    const list = RecordPanelAddress.listOf(from.path);
    // A deleted or discarded record goes back to its list; here that is what the panel was opened from.
    if (path === list) { this.guards.delete(from.path); this.go(under, true); return; }
    const created = from.params.id === 'new' && RecordPanelAddress.listOf(path) === list;
    if (path === from.path || created) {
      if (created) this.guards.delete(from.path);
      this.go([...under, href], true);
      return;
    }
    if (!this.open(href)) { if (replace) this.router.replace(href); else this.router.push(href); }
  }

  @bound private agree(): void {
    const leave = this.asked;
    this.asked = null;
    leave?.();
  }

  @bound private stay(): void { this.asked = null; }

  render(): ReactNode {
    const entries = this.entries;
    return (
      <>
        {entries.map((entry, index) => (
          <RecordPanelSheet
            key={entry.path}
            entry={entry}
            isTop={index === entries.length - 1}
            canGoBack={index > 0}
            onBack={this.back}
            onClose={this.close}
            onLeave={(href: string) => this.router.push(href)}
            navigate={(href: string, replace: boolean) => this.navigate(entry, href, replace)}
            guard={(hasUnsaved: (() => boolean) | null) => { if (hasUnsaved) this.guards.set(entry.path, hasUnsaved); else this.guards.delete(entry.path); }}
          />
        ))}
        <ConfirmDialog
          isOpen={Boolean(this.asked)}
          onClose={this.stay}
          onConfirm={this.agree}
          title={AdminI18n.t('collection.edit.unsavedChanges')}
          description={AdminI18n.t('collection.edit.panel.leaveUnsaved')}
          confirmLabel={AdminI18n.t('collection.edit.discard')}
        />
      </>
    );
  }
}
