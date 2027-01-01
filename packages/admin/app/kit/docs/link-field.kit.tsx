import { ReactNode } from 'react';
import { FrameworkIcons } from '@fromcode119/react';
import { KitCopy } from '@/app/kit/kit-copy';
import { LinkField } from '@/components/ui/view/link-field.client';
import { ILinkFieldTarget } from '@/components/ui/interfaces/link-field-target.interface';
import { KitPlay } from '@/app/kit/view/kit-play.client';
import { KitDoc } from '@/app/kit/kit-doc';

/** LinkField: where a button or a picture leads. */
export class LinkFieldKit {
  private static t(key: string): string {
    return KitCopy.t(`docs.link-field.${key}`);
  }

  private static get targets(): ILinkFieldTarget[] {
    const t = LinkFieldKit.t;
    const page = { kind: t('pages'), icon: <FrameworkIcons.File size={15} /> };
    return [
      { value: '/', title: t('home'), address: '/', ...page },
      { value: '/about', title: t('about'), address: '/about', ...page },
      { value: '/contact', title: t('contact'), address: '/contact', ...page },
    ];
  }

  private static field(initial: string): ReactNode {
    const search = async (typed: string) => LinkFieldKit.targets.filter((target) => `${target.title} ${target.address}`.toLowerCase().includes(typed.toLowerCase()));
    return (
      <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><KitPlay initial={initial}>{(value: string, set) => (
        <LinkField label={LinkFieldKit.t('label')} value={value} current={LinkFieldKit.targets.find((target) => target.value === value) ?? null} search={search} onChange={(next) => set(next)} />
      )}</KitPlay></div>
    );
  }

  static doc(): KitDoc {
    const t = LinkFieldKit.t;
    return {
      slug: 'link-field', name: 'LinkField', group: KitCopy.t('docs.fields-more.forms'),
      intro: t('intro'),
      from: "import { LinkField } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('empty'), text: t('emptyText'), demo: LinkFieldKit.field(''), code: '<LinkField label="Link" value="" search={search} onChange={setLink} />' },
        { title: t('chosen'), demo: LinkFieldKit.field('/about'), code: '<LinkField label="Link" value="/about" current={target} search={search} onChange={setLink} />' },
        { title: t('address'), demo: LinkFieldKit.field('https://example.com'), code: '<LinkField label="Link" value="https://example.com" search={search} onChange={setLink} />' },
      ],
      options: [
        { name: 'value', type: 'string', does: t('optValue') },
        { name: 'current', type: 'ILinkFieldTarget | null', initial: 'null', does: t('optCurrent') },
        { name: 'search', type: '(typed) => Promise<ILinkFieldTarget[]>', does: t('optSearch') },
        { name: 'onChange', type: '(value, target) => void', does: t('optChange') },
      ],
    };
  }
}
