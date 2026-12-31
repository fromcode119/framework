import { KitCopy } from '@/app/kit/kit-copy';
import { PeriodField } from '@/components/ui/period-field/view/index.client';
import { KitPlay } from '@/app/kit/view/kit-play.client';
import { KitDoc } from '@/app/kit/kit-doc';

/** PeriodField: from when to when, with one calendar. */
export class PeriodFieldKit {
  private static t(key: string): string {
    return KitCopy.t(`docs.period-field.${key}`);
  }

  private static field(props: Record<string, any>, initial: Record<string, any>): any {
    return <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><KitPlay initial={initial}>{(value, set) => <PeriodField {...(props as any)} value={value} onChange={set} />}</KitPlay></div>;
  }

  static doc(): KitDoc {
    const t = PeriodFieldKit.t;
    return {
      slug: 'period-field', name: 'PeriodField', group: KitCopy.t('docs.fields-more.forms'),
      intro: t('intro'),
      from: "import { PeriodField } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('open'), text: t('openText'), demo: PeriodFieldKit.field({}, { start: null, end: null }), code: '<PeriodField value={{ start: null, end: null }} onChange={setPeriod} />' },
        { title: t('both'), demo: PeriodFieldKit.field({}, { start: '2027-02-13', end: '2027-02-15' }), code: "<PeriodField value={{ start: '2027-02-13', end: '2027-02-15' }} min={today} … />" },
        { title: t('fixed'), text: t('fixedText'), demo: PeriodFieldKit.field({ startFixed: true }, { start: '2027-02-13', end: '2027-02-15' }), code: '<PeriodField startFixed … />' },
        { title: t('error'), demo: PeriodFieldKit.field({ error: t('errorSample') }, { start: null, end: null }), code: '<PeriodField error="This overlaps another period." … />' },
      ],
      options: [
        { name: 'value, onChange', type: '{ start, end }, (value) => void', does: t('optValue') },
        { name: 'min', type: 'string', does: t('optMin') },
        { name: 'startFixed', type: 'boolean', initial: 'false', does: t('optFixed') },
        { name: 'error', type: 'string', does: t('optError') },
      ],
    };
  }
}
