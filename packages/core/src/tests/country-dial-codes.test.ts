import { describe, expect, it } from 'vitest';
import { CountryDialCodes } from '@core/utils/country-dial-codes';

describe('CountryDialCodes', () => {
  it('writes a number typed as at home the way it is dialled from abroad', () => {
    for (const [country, typed, whole] of [
      ['BG', '0881234567', '+359881234567'], ['BG', '88 123 45 67', '+359881234567'], ['IT', '02 1234 5678', '+390212345678'],
      ['HU', '06 20 123 4567', '+36201234567'], ['RU', '8 912 345 67 89', '+79123456789'], ['US', '(201) 555-0123', '+12015550123'], ['BG', ' ', ''],
    ]) expect(CountryDialCodes.toInternational(country, typed)).toBe(whole);
  });

  it('finds the country of a number, preferring the one it is asked from where a code is shared', () => {
    expect(CountryDialCodes.countryOf('359881234567', 'DE')).toBe('BG');
    expect(CountryDialCodes.countryOf('15062345678')).toBe('US');
    expect(CountryDialCodes.countryOf('15062345678', 'CA')).toBe('CA');
    expect(CountryDialCodes.countryOf('999')).toBe('');
  });
});
