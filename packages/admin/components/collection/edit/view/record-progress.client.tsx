import { ReactNode } from 'react';
import { Reactor, prop, state, watch } from '@fromcode119/react-class-components';
import { IRecordsHubItem } from '@fromcode119/react';
import { CollectionRecordLinksDeclaration } from '@/components/collection/edit/collection-record-links-declaration';
import { RecordSteps } from '@/components/collection/edit/record-steps';
import { RecordPartSource } from '@/components/collection/edit/view/record-part-source.client';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { TimezoneUtils } from '@/lib/timezone';

/**
 * The line of stages under a record's title: what has happened, when, and what is still to come. A stage
 * another record stands for (a payment, an invoice, a shipment) opens that record.
 */
export class RecordProgress extends Reactor {
  @prop declare collection: any;
  @prop declare formData: Record<string, any>;
  @prop declare recordId: string;
  @prop declare reads: number;
  @prop declare onOpen: (href: string) => void;

  /** Null until the linked records are known. */
  @state private linked: { items: IRecordsHubItem[]; parts: string[] } | null = null;

  private asked = '';
  private alive = false;

  componentDidMount(): void {
    this.alive = true;
    this.onUnmount(() => { this.alive = false; });
    void this.ask();
  }

  @watch('formData', 'reads')
  protected onRecordChanged(): void { void this.ask(); }

  private get links(): CollectionRecordLinksDeclaration | null {
    return RecordSteps.declared(this.collection).some((step) => step.part)
      ? CollectionRecordLinksDeclaration.of(this.collection, this.formData, this.recordId, this.reads)
      : null;
  }

  private async ask(): Promise<void> {
    const links = this.links;
    const key = links?.reloadKey || '-';
    if (key === this.asked) return;
    this.asked = key;
    if (!links) { this.linked = { items: [], parts: [] }; return; }
    // The linked-records list reports a failed load; here the record's own fields still say what they know.
    const answer = await RecordPartSource.load(links.url, false, links.reads).catch(() => ({ items: [], parts: [] }));
    if (this.alive && this.asked === key) this.linked = answer;
  }

  render(): ReactNode {
    if (!RecordSteps.declared(this.collection).length) return null;
    const steps = RecordSteps.of(this.collection, this.formData || {}, this.linked?.items || [], this.linked?.parts || []);
    if (!steps.length) return null;
    const name = AdminClass.of('stages');
    return (
      <ol className={name} data-waiting={this.linked ? undefined : 'true'} aria-label={AdminI18n.t('collection.edit.progress')}>
        {steps.map((step) => (
          <li key={step.name} className={`${name}__step`} data-state={step.stopped ? 'stopped' : step.done ? 'done' : 'open'} aria-current={step.stopped ? 'step' : undefined}>
            <span className={`${name}__dot`} aria-hidden="true" />
            {step.href
              ? <button type="button" className={`${name}__label`} onClick={() => this.onOpen(step.href)}>{step.label}</button>
              : <span className={`${name}__label`}>{step.label}</span>}
            <span className={`${name}__date`}>{step.date ? TimezoneUtils.formatSystemDateOnly(step.date, '') : null}</span>
          </li>
        ))}
      </ol>
    );
  }
}
