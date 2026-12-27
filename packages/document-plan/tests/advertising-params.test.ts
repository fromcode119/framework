import { describe, expect, it } from 'vitest';
import { AdvertisingParams } from '../src/plan/advertising-params';

describe('AdvertisingParams', () => {
  it('takes out only what an advertisement added', () => {
    expect(AdvertisingParams.without('?utm_source=mail&UTM_Campaign=a&fbclid=1')).toBe('');
    expect(AdvertisingParams.without('?find=red+box&gclid=1&page=2')).toBe('?find=red+box&page=2');
    expect(AdvertisingParams.without('?q=a%20b')).toBe('?q=a%20b');
    expect(AdvertisingParams.without('')).toBe('');
  });
});
