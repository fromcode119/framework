import { KeyboardEvent, ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { IFeaturePerson } from '@/components/features/interfaces/feature-person.interface';

/** Accounts of the site, found by name or email as it is typed and kept as chips. */
export class PersonPicker extends PureReactor {
  @prop declare label: string;
  @prop declare placeholder: string;
  @prop declare chosen: readonly IFeaturePerson[];
  @prop declare text: string;
  @prop declare search: (typed: string) => Promise<readonly IFeaturePerson[]>;
  @prop declare onText: (text: string) => void;
  @prop declare onAdd: (person: IFeaturePerson) => void;
  @prop declare onRemove: (person: IFeaturePerson) => void;

  @state private found: readonly IFeaturePerson[] | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private asked = '';

  componentWillUnmount(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private get offered(): readonly IFeaturePerson[] {
    return (this.found ?? []).filter((person) => !this.chosen.some((one) => one.id === person.id));
  }

  @bound private onInput(event: { target: { value: string } }): void {
    const text = event.target.value;
    this.onText(text);
    this.asked = text.trim();
    if (this.timer) clearTimeout(this.timer);
    if (!this.asked) {
      this.found = null;
      return;
    }
    this.timer = setTimeout(() => void this.ask(this.asked), 200);
  }

  private async ask(typed: string): Promise<void> {
    const people = await this.search(typed).catch(() => null);
    if (typed === this.asked) this.found = people;
  }

  private choose(person: IFeaturePerson): void {
    this.asked = '';
    this.found = null;
    this.onAdd(person);
  }

  @bound private onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Backspace' && !this.text && this.chosen.length) this.onRemove(this.chosen[this.chosen.length - 1]);
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (this.text.trim() && this.offered.length === 1) this.choose(this.offered[0]);
  }

  private renderOffered(): ReactNode {
    if (!this.found || !this.text.trim()) return null;
    return (
      <div className="fc-person-picker__list">
        {this.offered.map((person) => (
          <button key={person.id} type="button" className="fc-person-picker__option" onClick={() => this.choose(person)}>
            <span>{person.name}</span>
            {person.email === person.name ? null : <span className="fc-person-picker__email">{person.email}</span>}
          </button>
        ))}
        {this.offered.length ? null : <p className="fc-person-picker__none">{AdminI18n.t('settings.features.noSuchPerson')}</p>}
      </div>
    );
  }

  render(): ReactNode {
    return (
      <div className="fc-field-stack">
        <span className="fc-field-label">{this.label}</span>
        <div className="fc-person-picker">
          <div className="fc-chip-input">
            {this.chosen.map((person) => (
              <span key={person.id} className="fc-chip fc-chip--removable" title={person.email}>
                {person.name}
                <button type="button" className="fc-chip__remove" aria-label={AdminI18n.t('fields.chipInput.remove', { value: person.name })} onClick={() => this.onRemove(person)}>
                  <FrameworkIcons.X size={12} />
                </button>
              </span>
            ))}
            <input type="text" className="fc-chip-input__entry" aria-label={this.placeholder} placeholder={this.placeholder} value={this.text} onChange={this.onInput} onKeyDown={this.onKeyDown} />
          </div>
          {this.renderOffered()}
        </div>
      </div>
    );
  }
}
