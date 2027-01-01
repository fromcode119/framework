import { KeyboardEvent, ReactNode } from 'react';
import { PureReactor, Ref, bound, prop, ref, state, watch } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { LinkFieldAddress } from '@/components/ui/link-field-address';
import { ILinkFieldTarget } from '@/components/ui/interfaces/link-field-target.interface';
import { UiFieldUtils } from '@/lib/ui';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Where a button or a picture leads: found by name among what the site has, or written as an address.
 *
 * `search` answers with what it finds, each under its `kind`. What is typed can always be used as it
 * stands when it is an address, an email or a phone number, and the row that does it says so.
 */
export class LinkField extends PureReactor {
  declare props: Pick<LinkField, 'label' | 'value' | 'current' | 'search' | 'onChange'>;

  @prop declare label?: string;
  @prop declare value: string;
  /** What the stored value points at, when it is known; otherwise the value itself is shown. */
  @prop declare current?: ILinkFieldTarget | null;
  @prop declare search: (typed: string) => Promise<ILinkFieldTarget[]>;
  @prop declare onChange: (value: string, target: ILinkFieldTarget | null) => void;

  @state private open = false;
  @state private typed = '';
  @state private found: ILinkFieldTarget[] | null = null;
  @state private marked = 0;
  @ref private declare root: Ref<HTMLDivElement>;
  @ref private declare trigger: Ref<HTMLButtonElement>;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private asked = 0;

  @watch('open') protected listenOutside(next: boolean): void {
    if (next) document.addEventListener('mousedown', this.onOutside);
    else document.removeEventListener('mousedown', this.onOutside);
  }

  componentWillUnmount(): void {
    document.removeEventListener('mousedown', this.onOutside);
    if (this.timer) clearTimeout(this.timer);
    this.asked += 1;
  }

  @bound private onOutside(event: MouseEvent): void {
    if (!this.root.current?.contains(event.target as Node)) this.open = false;
  }

  /** An address is opened as it stands, to be corrected; a page or product starts a new search. */
  @bound private show(): void {
    const typed = this.value && !this.current ? LinkFieldAddress.shown(this.value) : '';
    this.typed = typed;
    this.marked = 0;
    this.found = null;
    this.open = true;
    void this.ask(typed);
  }

  private async ask(typed: string): Promise<void> {
    const turn = this.asked += 1;
    const found = await this.search(typed.trim()).catch(() => []);
    if (turn === this.asked) this.found = found;
  }

  @bound private onType(event: { target: { value: string } }): void {
    const typed = event.target.value;
    this.typed = typed;
    this.marked = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.ask(typed), 200);
  }

  private choose(value: string, target: ILinkFieldTarget | null): void {
    this.open = false;
    this.onChange(value, target);
    this.trigger.current?.focus();
  }

  /** What is typed, when it can be a link by itself, then what was found. */
  private get offered(): Array<{ target: ILinkFieldTarget | null; value: string }> {
    const address = LinkFieldAddress.of(this.typed);
    const found = (this.found ?? []).map((target) => ({ target, value: target.value }));
    return address ? [...found, { target: null, value: address }] : found;
  }

  @bound private onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    const rows = this.offered;
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.open = false;
      this.trigger.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (rows.length) this.marked = (this.marked + step + rows.length) % rows.length;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = rows[this.marked];
      if (row) this.choose(row.value, row.target);
    }
  }

  private renderRows(name: string): ReactNode {
    const rows = this.offered;
    if (!rows.length) return this.found ? <p className={`${name}__none`}>{this.typed.trim() ? AdminI18n.t('ui.link.none') : null} {AdminI18n.t('ui.link.hint')}</p> : null;
    return rows.map((row, index) => {
      const heading = row.target && row.target.kind !== rows[index - 1]?.target?.kind ? row.target.kind : '';
      return (
        <div key={`${index}-${row.value}`} role="presentation">
          {heading ? <p className={`${name}__kind`}>{heading}</p> : null}
          <button type="button" role="option" aria-selected={index === this.marked} className={`${name}__option`} onMouseEnter={() => { this.marked = index; }} onClick={() => this.choose(row.value, row.target)}>
            <span className={`${name}__icon`} aria-hidden="true">{row.target?.icon ?? <FrameworkIcons.Link size={15} />}</span>
            <span className={`${name}__title`}>{row.target ? row.target.title : AdminI18n.t('ui.link.use', { address: LinkFieldAddress.shown(row.value) })}</span>
            {row.target?.address ? <span className={`${name}__address`}>{row.target.address}</span> : null}
          </button>
        </div>
      );
    });
  }

  render(): ReactNode {
    const name = AdminClass.of('link-field');
    const { current, value } = this;
    return (
      <div className="fc-field-stack" ref={this.root}>
        {this.label ? <span className="fc-field-label">{this.label}</span> : null}
        <div className={name} data-open={this.open ? 'true' : undefined}>
          <button ref={this.trigger} type="button" className={`${UiFieldUtils.getFieldClasses(FieldSize.MD)} ${name}__box`} aria-haspopup="listbox" aria-expanded={this.open}
            aria-label={[this.label, current?.title || value || AdminI18n.t('ui.link.empty')].filter(Boolean).join(': ')} onClick={() => (this.open ? (this.open = false) : this.show())}>
            <span className={`${name}__icon`} aria-hidden="true">{current?.icon ?? <FrameworkIcons.Link size={15} />}</span>
            {value ? <span className={`${name}__title`}>{current?.title || LinkFieldAddress.shown(value)}</span> : <span className={`${name}__empty`}>{AdminI18n.t('ui.link.empty')}</span>}
            {value && current ? <span className={`${name}__address`}>{current.kind}</span> : null}
          </button>
          {value ? <button type="button" className={`${name}__clear`} aria-label={[AdminI18n.t('common.remove'), this.label].filter(Boolean).join(': ')} onClick={() => this.choose('', null)}><FrameworkIcons.Close size={14} /></button> : null}
        </div>
        {this.open ? (
          <div className={`${name}__panel`}>
            <input autoFocus type="text" className={UiFieldUtils.getFieldClasses(FieldSize.MD)} value={this.typed} onFocus={(event) => event.target.select()} onChange={this.onType} onKeyDown={this.onKeyDown}
              placeholder={AdminI18n.t('ui.link.search')} aria-label={AdminI18n.t('ui.link.search')} />
            <div className={`${name}__options`} role="listbox" aria-label={this.label}>{this.renderRows(name)}</div>
          </div>
        ) : null}
      </div>
    );
  }
}
