import { ReactNode } from 'react';
import { KitCopy } from '@/app/kit/kit-copy';
import { LimitField } from '@/components/ui/view/limit-field.client';
import { KitPlay } from '@/app/kit/view/kit-play.client';
import { KitDoc } from '@/app/kit/kit-doc';

/** LimitField: no limit, or how many. */
export class LimitFieldKit {
  private static t(key: string): string {
    return KitCopy.t(`docs.limit-field.${key}`);
  }

  private static field(initial: number | null, unit: string, disabled = false): ReactNode {
    return <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><KitPlay initial={initial}>{(value, set) => <LimitField label={LimitFieldKit.t('label')} value={value} onChange={set} unit={unit} disabled={disabled} />}</KitPlay></div>;
  }

  static doc(): KitDoc {
    const t = LimitFieldKit.t;
    return {
      slug: 'limit-field', name: 'LimitField', group: KitCopy.t('docs.fields-more.forms'),
      intro: t('intro'),
      from: "import { LimitField } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('none'), text: t('noneText'), demo: LimitFieldKit.field(null, t('unit')), code: '<LimitField value={null} onChange={setLimit} unit="downloads" />' },
        { title: t('limited'), demo: LimitFieldKit.field(30, t('days')), code: '<LimitField value={30} onChange={setDays} unit="days" />' },
        { title: t('missing'), text: t('missingText'), demo: LimitFieldKit.field(null, t('unit')), code: '<LimitField value={null} onChange={setLimit} unit="downloads" />' },
        { title: t('locked'), demo: LimitFieldKit.field(3, t('unit'), true), code: '<LimitField value={3} disabled … />' },
        { title: t('schema'), text: t('schemaText'), demo: LimitFieldKit.field(-1, t('days')), code: "{ name: 'expiry', type: 'number', admin: { component: 'LimitField', unit: 'days', noLimitValue: -1 } }" },
      ],
      options: [
        { name: 'value, onChange', type: 'number | null, (value) => void', does: t('optValue') },
        { name: 'unit', type: 'string', does: t('optUnit') },
        { name: 'noLimitValue', type: 'number | null', initial: 'null', does: t('optNone') },
        { name: 'label', type: 'string', does: t('optLabel') },
        { name: 'disabled', type: 'boolean', initial: 'false', does: t('optDisabled') },
      ],
    };
  }
}
