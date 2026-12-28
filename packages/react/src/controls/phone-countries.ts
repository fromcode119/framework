import { CountryDialCodes } from '@fromcode119/core/client';

/** The countries a phone number can be from, named and sorted in the page's language. */
export class PhoneCountries {
  /** The flag as text; a system that draws no flags shows the country's two letters. */
  static flag(country: string): string {
    return String.fromCodePoint(...[...country].map((letter) => 0x1f1a5 + letter.charCodeAt(0)));
  }

  static nameOf(country: string, locale: string): string {
    return new Intl.DisplayNames([locale || 'en'], { type: 'region' }).of(country) || country;
  }

  /** Those whose name, letters or code hold `search`; the one the number starts from comes first. */
  static matching(search: string, first: string, locale: string): Array<{ country: string; name: string }> {
    const plain = (text: string): string => text.toLocaleLowerCase(locale || undefined).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const wanted = plain(search);
    const code = wanted.replace(/^(\+|00)/, '');
    return CountryDialCodes.countries
      .map((country) => ({ country, name: PhoneCountries.nameOf(country, locale) }))
      .filter(({ country, name }) => !wanted || plain(name).includes(wanted) || country.toLowerCase() === wanted || (/^\d+$/.test(code) && CountryDialCodes.codeOf(country).startsWith(code)))
      .sort((a, b) => Number(b.country === first) - Number(a.country === first) || a.name.localeCompare(b.name, locale || undefined));
  }
}
