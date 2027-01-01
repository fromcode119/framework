import { ReactNode } from 'react';
import { KitCopy } from '@/app/kit/kit-copy';
import { PictureField } from '@/components/ui/view/picture-field.client';
import { KitPlay } from '@/app/kit/view/kit-play.client';
import { KitDoc } from '@/app/kit/kit-doc';

/** PictureField: one picture or video kept by its address. */
export class PictureFieldKit {
  private static readonly PICTURE = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#0f766e"/></svg>');

  private static t(key: string): string {
    return KitCopy.t(`docs.picture-field.${key}`);
  }

  private static field(initial: string, src = '', name = '', fact = ''): ReactNode {
    return (
      <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><KitPlay initial={initial}>{(value: string, set) => (
        <PictureField label={PictureFieldKit.t('label')} value={value} src={value === initial ? src : undefined} name={value === initial ? name : undefined} fact={value === initial ? fact : undefined}
          onPick={(item) => set(item.url)} onAddress={set} onRemove={() => set('')} />
      )}</KitPlay></div>
    );
  }

  static doc(): KitDoc {
    const t = PictureFieldKit.t;
    return {
      slug: 'picture-field', name: 'PictureField', group: KitCopy.t('docs.fields-more.forms'),
      intro: t('intro'),
      from: "import { PictureField } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('chosen'), text: t('chosenText'), demo: PictureFieldKit.field('hero.jpg', PictureFieldKit.PICTURE, 'hero.jpg', t('fact')), code: '<PictureField label="Picture" value={value} src={url} name="hero.jpg" fact="Comes with the theme"\n  onPick={pick} onAddress={setAddress} onRemove={clear} />' },
        { title: t('empty'), demo: PictureFieldKit.field(''), code: '<PictureField label="Picture" value="" onPick={pick} onRemove={clear} />' },
        { title: t('broken'), text: t('brokenText'), demo: PictureFieldKit.field('missing.jpg', 'data:image/png;base64,AA==', 'missing.jpg'), code: '<PictureField value="/missing.jpg" … />' },
      ],
      options: [
        { name: 'value', type: 'string', does: t('optValue') },
        { name: 'src', type: 'string', does: t('optSrc') },
        { name: 'name, fact', type: 'string', does: t('optName') },
        { name: 'video', type: 'boolean', initial: 'false', does: t('optVideo') },
        { name: 'onPick', type: '(item) => void', does: t('optPick') },
        { name: 'onAddress', type: '(address) => void', does: t('optAddress') },
        { name: 'onRemove', type: '() => void', does: t('optRemove') },
      ],
    };
  }
}
