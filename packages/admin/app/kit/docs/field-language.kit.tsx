import { ReactNode } from 'react';
import { KitCopy } from '@/app/kit/kit-copy';
import { FieldLanguage } from '@/components/ui/view/field-language.client';
import { IFieldLanguageOption } from '@/components/ui/interfaces/field-language-option.interface';
import { Input } from '@/components/ui/view/input.client';
import { TextArea } from '@/components/ui/view/text-area.client';
import { KitPlay } from '@/app/kit/view/kit-play.client';
import { KitDoc } from '@/app/kit/kit-doc';

/** FieldLanguage: the language a text is being written in, inside its field. */
export class FieldLanguageKit {
  private static get languages(): IFieldLanguageOption[] {
    return ['en', 'de'].map((code) => ({ code, label: FieldLanguageKit.t(code) }));
  }

  private static t(key: string): string {
    return KitCopy.t(`docs.field-language.${key}`);
  }

  private static field(multiline: boolean): ReactNode {
    const t = FieldLanguageKit.t;
    return (
      <div className="fc-kitdoc__cell fc-kitdoc__cell--wide"><KitPlay initial={{ active: 'en', en: t('text'), de: '' }}>{(value: Record<string, string>, set) => {
        const typed = (event: { target: { value: string } }) => set({ ...value, [value.active]: event.target.value });
        const shown = { value: value[value.active], onChange: typed, placeholder: value.en, 'aria-label': t('label') };
        return (
          <FieldLanguage languages={FieldLanguageKit.languages} active={value.active} onSelect={(active) => set({ ...value, active })} multiline={multiline} note={value[value.active] ? null : t('untranslated')}>
            {multiline ? <TextArea {...shown} /> : <Input type="text" {...shown} />}
          </FieldLanguage>
        );
      }}</KitPlay></div>
    );
  }

  static doc(): KitDoc {
    const t = FieldLanguageKit.t;
    return {
      slug: 'field-language', name: 'FieldLanguage', group: KitCopy.t('docs.fields-more.forms'),
      intro: t('intro'),
      from: "import { FieldLanguage } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('line'), text: t('lineText'), demo: FieldLanguageKit.field(false), code: '<FieldLanguage languages={languages} active="en" onSelect={setLanguage} note={note}>\n  <Input value={text} onChange={setText} />\n</FieldLanguage>' },
        { title: t('tall'), demo: FieldLanguageKit.field(true), code: '<FieldLanguage languages={languages} active="en" onSelect={setLanguage} multiline>\n  <TextArea value={text} onChange={setText} />\n</FieldLanguage>' },
      ],
      options: [
        { name: 'languages', type: 'IFieldLanguageOption[]', does: t('optLanguages') },
        { name: 'active, onSelect', type: 'string, (code) => void', does: t('optActive') },
        { name: 'note', type: 'ReactNode', does: t('optNote') },
        { name: 'multiline', type: 'boolean', initial: 'false', does: t('optMultiline') },
      ],
    };
  }
}
