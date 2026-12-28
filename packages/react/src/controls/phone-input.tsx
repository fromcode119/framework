import { FocusEvent, KeyboardEvent, ReactNode, createRef } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { CountryDialCodes, PlatformCountryUtils, SystemConstants } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import '@react/controls/control-translations';
import { PhoneCountries } from '@react/controls/phone-countries';
import { IPhoneInputProps } from '@react/controls/interfaces/phone-input-props.interface';

/**
 * A phone number with its country beside it. It starts on the site's own country (Settings → Localization) and
 * reports the whole international number, whether the visitor types it as at home, with a leading 0, or
 * pastes it with its code.
 */
export class PhoneInput extends PluginComponent<Pick<IPhoneInputProps, keyof IPhoneInputProps>> {
  private readonly root = createRef<HTMLSpanElement>();
  private readonly opener = createRef<HTMLButtonElement>();
  private readonly number = createRef<HTMLInputElement>();
  private readonly search = createRef<HTMLInputElement>();
  private readonly list = createRef<HTMLUListElement>();
  /** What was last reported, to tell a value given from outside from our own coming back. */
  private reported = this.props.value;
  @state country: string = this.read(this.props.value).country;
  @state text: string = this.read(this.props.value).text;
  @state open: boolean = false;
  @state wanted: string = '';
  @state active: number = 0;

  private get home(): string {
    return PlatformCountryUtils.resolve(this.globalSettings[SystemConstants.PUBLIC_SETTINGS_NAMESPACE] as Record<string, unknown>).country;
  }

  componentDidUpdate(prev: Readonly<Pick<IPhoneInputProps, keyof IPhoneInputProps>>): void {
    if (prev.value !== this.props.value && this.props.value !== this.reported) {
      this.reported = this.props.value;
      this.setState(this.read(this.props.value));
    }
  }

  private static international(text: string): string {
    const compact = text.trim().replace(/^00/, '+');
    return compact.startsWith('+') ? compact.replace(/\D/g, '') : '';
  }

  /** A number split into its country and what follows the code. */
  private read(value: string, preferred: string = this.home): { country: string; text: string } {
    const digits = PhoneInput.international(value);
    const country = digits ? CountryDialCodes.countryOf(digits, preferred) : preferred;
    if (!digits || !country) return { country, text: value.trim() };
    const code = CountryDialCodes.codeOf(country);
    const spaced = value.trim().replace(/^(\+|00)\s*/, '');
    return { country, text: spaced.startsWith(code) ? spaced.slice(code.length).replace(/^[\s().-]+/, '') : digits.slice(code.length) };
  }

  private report(country: string, text: string): void {
    const digits = PhoneInput.international(text);
    this.reported = digits ? `+${digits}` : CountryDialCodes.toInternational(country, text);
    this.props.onChange(this.reported);
  }

  private type(text: string): void {
    const digits = PhoneInput.international(text);
    const country = (digits && CountryDialCodes.countryOf(digits, this.country)) || this.country;
    this.setState({ text, country });
    this.report(country, text);
  }

  /** A number typed or pasted with its code keeps it until the visitor is done; then the code is the one beside the box. */
  @bound private settle(): void {
    if (PhoneInput.international(this.text)) this.setState(this.read(this.text, this.country));
  }

  private get found(): Array<{ country: string; name: string }> {
    return PhoneCountries.matching(this.wanted, this.home, this.locale);
  }

  @bound private toggle(): void {
    if (this.open) this.setState({ open: false });
    else this.setState({ open: true, wanted: '', active: 0 }, () => {
      this.search.current?.focus({ preventScroll: true });
      this.root.current?.querySelector('.fc-pop')?.scrollIntoView({ block: 'nearest' });
    });
  }

  private pick(country: string): void {
    this.setState({ country, open: false }, () => this.number.current?.focus());
    if (this.text.trim()) this.report(country, this.text);
  }

  private move(to: number): void {
    this.setState({ active: to }, () => this.list.current?.children[to]?.scrollIntoView({ block: 'nearest' }));
  }

  @bound private onSearchKey(event: KeyboardEvent): void {
    const found = this.found;
    if (event.key === 'Escape') this.setState({ open: false }, () => this.opener.current?.focus());
    else if (event.key === 'ArrowDown') this.move(Math.min(found.length - 1, this.active + 1));
    else if (event.key === 'ArrowUp') this.move(Math.max(0, this.active - 1));
    else if (event.key === 'Enter') {
      if (found[this.active]) this.pick(found[this.active].country);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  @bound private onBlur(event: FocusEvent): void {
    if (this.open && !this.root.current?.contains(event.relatedTarget as Node | null)) this.open = false;
  }

  private renderCountries(): ReactNode {
    const found = this.found;
    const listId = `${this.props.id}-countries`;
    const search = this.t('controls.phone.search', undefined, 'Search for a country or code');
    return (
      <span className="fc-pop fc-phone__countries">
        <input
          ref={this.search} className={`${this.props.inputClass} fc-phone__search`} type="text" role="combobox" autoComplete="off" placeholder={search} aria-label={search}
          aria-expanded="true" aria-controls={listId} aria-activedescendant={found[this.active] ? `${listId}-${found[this.active].country}` : undefined}
          value={this.wanted} onChange={(event) => this.setState({ wanted: event.target.value, active: 0 })} onKeyDown={this.onSearchKey}
        />
        {found.length ? null : <span className="fc-phone__none" role="status">{this.t('controls.phone.none', undefined, 'No country matches')}</span>}
        <ul className="fc-phone__list" id={listId} role="listbox" aria-label={this.t('controls.phone.country', undefined, 'Country code')} ref={this.list} onMouseDown={(event) => event.preventDefault()}>
          {found.map(({ country, name }, index) => (
            <li
              key={country} id={`${listId}-${country}`} role="option" aria-selected={country === this.country}
              className={`fc-phone__option${index === this.active ? ' is-active' : ''}`} onMouseEnter={() => { this.active = index; }} onClick={() => this.pick(country)}
            >
              <span className="fc-phone__flag" aria-hidden="true">{PhoneCountries.flag(country)}</span>
              <span className="fc-phone__name">{name}</span>
              <span className="fc-phone__code">+{CountryDialCodes.codeOf(country)}</span>
            </li>
          ))}
        </ul>
      </span>
    );
  }

  /** Names no country while closed: the native storefront renderer has no `Intl.DisplayNames`, and a page that asks for it is drawn the slow way. */
  render(): ReactNode {
    const { id, name, inputClass, invalid } = this.props;
    const code = CountryDialCodes.codeOf(this.country);
    const label = this.t('controls.phone.country', undefined, 'Country code');
    return (
      <span className="fc-phone" data-code={code.length} ref={this.root} onBlur={this.onBlur}>
        <button type="button" className="fc-phone__opener" ref={this.opener} aria-haspopup="listbox" aria-expanded={this.open} aria-label={code ? `${label}: +${code}` : label} onClick={this.toggle}>
          {code ? <span className="fc-phone__flag" aria-hidden="true">{PhoneCountries.flag(this.country)}</span> : null}
          <span>+{code}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <input
          ref={this.number} id={id} name={name} className={`${inputClass} fc-phone__input`} type="tel" autoComplete="tel" placeholder={CountryDialCodes.exampleOf(this.country)}
          aria-invalid={invalid || undefined} value={this.text} onChange={(event) => this.type(event.target.value)} onBlur={this.settle}
        />
        {this.open ? this.renderCountries() : null}
      </span>
    );
  }
}
