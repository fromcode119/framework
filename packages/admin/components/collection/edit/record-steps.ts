import { ICollectionRecordStep, ICollectionRecordStepCondition } from '@fromcode119/core/client';
import { IRecordsHubItem } from '@fromcode119/react';
import { ReadOnlyFieldValue } from '@/components/collection/view/read-only-field-value.client';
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
    const stopped = Boolean(stoppedBy && RecordSteps.holds(stoppedBy, record));
    const steps = RecordSteps.declared(collection)
      .filter((step) => !step.only || RecordSteps.holds(step.only, record))
      .map((step) => ({ step, linked: RecordSteps.earliest(items, step.part) }))
      .filter(({ step, linked }) => step.field || step.when || linked || RecordSteps.isProvided(step.part, provided))
      .map(({ step, linked }): IRecordStepView => {
        const date = step.field ? record?.[step.field] : undefined;
        const done = Boolean(date) || (step.when ? RecordSteps.holds(step.when, record) : !step.field && Boolean(linked));
        return { name: step.name, label: step.label, state: done ? 'done' : 'open', date: done ? String(date || linked?.date || '') : '', href: linked?.href || '' };
      });
    if (!stopped || !stoppedBy) return steps;
    const field = (collection?.fields || []).find((candidate: any) => candidate?.name === stoppedBy.field);
    const label = ReadOnlyFieldValue.describe(field, record?.[stoppedBy.field]).trim();
    return [...steps.filter((step) => step.state === 'done'), { name: RecordSteps.STOPPED, label, state: 'stopped', date: '', href: '' }];
  }

  private static holds(condition: ICollectionRecordStepCondition, record: Record<string, any>): boolean {
    const value = String(record?.[condition.field] ?? '');
    if (condition.in) return condition.in.includes(value);
    return !(condition.notIn || []).includes(value);
  }

  private static isProvided(part: string | undefined, provided: string[]): boolean {
    return Boolean(part) && provided.some((term) => term === part || String(part).startsWith(`${term}.`));
  }

  /** The first record of that part: the stage was reached with it, whatever followed. */
  private static earliest(items: IRecordsHubItem[], part: string | undefined): IRecordsHubItem | undefined {
    const at = (item: IRecordsHubItem): number => Date.parse(String(item.date || '')) || Number.MAX_SAFE_INTEGER;
    return part ? items.filter((item) => item.part === part).sort((a, b) => at(a) - at(b))[0] : undefined;
  }
}
