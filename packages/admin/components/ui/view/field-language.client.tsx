import { Ref } from '@fromcode119/react-class-components';
import { ReactNode } from 'react';
import { PureReactor, bound, prop, ref, state, watch } from '@fromcode119/react-class-components';
import { FieldLocaleSwitcher } from '@/components/collection/field-locale-switcher';
import { IFieldLanguageOption } from '@/components/ui/interfaces/field-language-option.interface';
import { AdminClass } from '@/lib/admin-class';

/**
 * A text control with the language it is being written in, inside the control at its end.
 *
 * Wraps one `Input`, `TextArea` or rich text box. `note` is the line under it: that this language has no
 * translation yet, and what the site shows meanwhile. With one language there is nothing to choose and
 * only the control is drawn.
 */
export class FieldLanguage extends PureReactor {
  declare props: Pick<FieldLanguage, 'languages' | 'active' | 'onSelect' | 'note' | 'multiline'> & { children?: ReactNode };

  @prop declare languages: IFieldLanguageOption[];
  @prop declare active: string;
  @prop declare onSelect: (code: string) => void;
  @prop declare note?: ReactNode;
  /** The control is taller than one line: the button stays in its top corner. */
  @prop declare multiline?: boolean;

  @state private open = false;
  @ref private declare menuRef: Ref<HTMLDivElement>;

  @watch('open') protected listenOutside(next: boolean): void {
    if (next) document.addEventListener('mousedown', this.onOutside);
    else document.removeEventListener('mousedown', this.onOutside);
  }

  componentWillUnmount(): void {
    document.removeEventListener('mousedown', this.onOutside);
  }

  @bound private onOutside(event: MouseEvent): void {
    if (!this.menuRef.current?.contains(event.target as Node)) this.open = false;
  }

  @bound private toggle(): void {
    this.open = !this.open;
  }

  @bound private select(code: string): void {
    this.open = false;
    this.onSelect(code);
  }

  render(): ReactNode {
    if (this.languages.length < 2) return <>{this.props.children}</>;
    const name = AdminClass.of('field-language');
    return (
      <div className={`${name}${this.multiline ? ` ${name}--tall` : ''}`}>
        <div className={`${name}__box`}>
          {this.props.children}
          <div className={`${name}__switch`}>
            <FieldLocaleSwitcher activeLocale={this.active} activeLocaleCode={this.active} localeRegistry={this.languages}
              isOpen={this.open} onToggle={this.toggle} onSelect={this.select} menuRef={this.menuRef} />
          </div>
        </div>
        {this.note ? <p className={`${name}__note`}>{this.note}</p> : null}
      </div>
    );
  }
}
