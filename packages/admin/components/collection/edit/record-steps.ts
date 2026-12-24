import { ICollectionRecordStep, ICollectionRecordStepCondition } from '@fromcode119/core/client';
import { IRecordsHubItem } from '@fromcode119/react';
import { ReadOnlyFieldValue } from '@/components/collection/view/read-only-field-value.client';
import { TimezoneUtils } from '@/lib/timezone';
import { RecordValue } from '@/components/collection/edit/record-value';
import { IRecordStepView } from '@/components/collection/edit/interfaces/record-step-view.interface';

/**
 * How far a record has got, worked out from what the collection declares in `admin.record.steps`, the
 * record's own values and the records linked to it. Nothing is guessed: a stage passed over stays open,
 * and a stage whose day is not recorded carries no date.
 */
export class RecordSteps {
  static readonly STOPPED = 'stopped';

  static declared(collection: any): ICollectionRecordStep[] {
    const steps = collection?.admin?.record?.steps;
    return Array.isArray(steps) ? steps : [];
  }

  /** `provided`: the parts something on this site keeps records for; a stage only such a record reaches is left out without it. */
  static of(collection: any, record: Record<string, any>, items: IRecordsHubItem[], provided: string[]): IRecordStepView[] {
    const stoppedBy = collection?.admin?.record?.stopped as ICollectionRecordStepCondition | undefined;
    const stopped = Boolean(stoppedBy && RecordValue.holds(stoppedBy, record));
    const steps = RecordSteps.declared(collection)
      .filter((step) => !step.only || RecordValue.holds(step.only, record))
      .map((step) => ({ step, linked: RecordSteps.linked(items, step) }))
      .filter(({ step, linked }) => step.field || step.when || linked || RecordSteps.isProvided(step.part, provided))
      .map(({ step, linked }): IRecordStepView => {
        const date = (step.field && record?.[step.field]) || linked?.dates?.[step.name] || '';
        const byRecord = !step.field && !step.when && Boolean(linked) && !linked?.dates;
        const done = step.when ? RecordValue.holds(step.when, record) : Boolean(date) || byRecord;
        return { name: step.name, label: step.label, done, stopped: false, date: done ? String(date || (byRecord ? linked?.date : '') || '') : '', href: linked?.href || '' };
      });
    const ordered = RecordSteps.byDay(steps);
    if (!stopped || !stoppedBy) return ordered;
    const field = (collection?.fields || []).find((candidate: any) => candidate?.name === stoppedBy.field);
    const label = ReadOnlyFieldValue.describe(field, record?.[stoppedBy.field]).trim();
    return [...ordered.filter((step) => step.done), { name: RecordSteps.STOPPED, label, done: false, stopped: true, date: String(record?.[String(collection.admin.record.stoppedAt || '')] || ''), href: '' }];
  }

  /**
   * The reached stages whose day is known stand in the order of those days: a parcel sent before its
   * invoice was issued is not drawn after it. On one day, and for a stage with no day, the declared
   * order stays.
   */
  private static byDay(steps: IRecordStepView[]): IRecordStepView[] {
    const day = (step: IRecordStepView): string => {
      const parts = step.date ? TimezoneUtils.getZonedDateParts(step.date) : null;
      return parts ? [parts.year, parts.month, parts.day].map((part) => String(part).padStart(4, '0')).join('-') : '';
    };
    const dated = steps.filter((step) => day(step));
    const sorted = [...dated].sort((a, b) => day(a).localeCompare(day(b)));
    return steps.map((step) => (day(step) ? sorted[dated.indexOf(step)] : step));
  }

  private static isProvided(part: string | undefined, provided: string[]): boolean {
    return Boolean(part) && provided.some((term) => term === part || String(part).startsWith(`${term}.`));
  }

  /** A record that says which stages it stands for is asked about those alone: a refund is no payment received. */
  private static isAbout(item: IRecordsHubItem, step: ICollectionRecordStep): boolean {
    return !item.dates || step.name in item.dates;
  }

  /** The first record of that part to reach the stage; while none has, the first there is, so it can still be opened. */
  private static linked(items: IRecordsHubItem[], step: ICollectionRecordStep): IRecordsHubItem | undefined {
    const at = (item: IRecordsHubItem): number => Date.parse(String(item.dates?.[step.name] || item.date || '')) || Number.MAX_SAFE_INTEGER;
    const own = step.part ? items.filter((item) => item.part === step.part && RecordSteps.isAbout(item, step)).sort((a, b) => at(a) - at(b)) : [];
    return own.find((item) => item.dates?.[step.name]) || own[0];
  }
}
