import { describe, expect, it } from 'vitest';
import { StringUtils } from '@core/utils/string-utils';

describe('StringUtils', () => {
  it('keeps a date, and any value that is not a plain object, as it is', () => {
    const paidAt = new Date('2026-12-06T00:00:00.000Z');
    const bytes = Buffer.from('pdf');
    const row = StringUtils.toCamelCaseKeysDeep({ paid_at: paidAt, file_bytes: bytes, nested_row: { created_at: paidAt } }) as Record<string, any>;
    expect(row.paidAt).toBe(paidAt);
    expect(row.fileBytes).toBe(bytes);
    expect(row.nestedRow.createdAt).toBe(paidAt);
  });

  it('recursively normalizes object keys to camelCase', () => {
    expect(StringUtils.toCamelCaseKeysDeep({
      order_number: 'A-1',
      shipping_address: {
        postal_code: '1000',
        address_line_1: 'Main Street',
      },
      line_items: [
        { product_id: 7, unit_price: 9.99 },
      ],
    })).toEqual({
      orderNumber: 'A-1',
      shippingAddress: {
        postalCode: '1000',
        addressLine1: 'Main Street',
      },
      lineItems: [
        { productId: 7, unitPrice: 9.99 },
      ],
    });
  });

  it.each([['Holm Tagdækning', 'holm-tagdaekning'], ['Ørsted & Søn', 'orsted-son'], ['Łódź Dachy', 'lodz-dachy'], ['Straßer Bäder', 'strasser-bader'], ['Åkesson Måleri', 'akesson-maleri']])(
    'keeps every letter of "%s" in its address', (name, slug) => {
      expect(StringUtils.slugify(name)).toBe(slug);
    },
  );

  it.each([
    ['Покриви Иванов ООД', 'pokrivi-ivanov-ood'], ['Майстор Щерьо Йовчев', 'maystor-shteryo-yovchev'], ['Къща Ямбол', 'kashta-yambol'],
    ['Στέγες Παπαδόπουλος', 'steges-papadopoulos'], ['Εύβοια Ναύπακτος', 'evvoia-nafpaktos'], ['Ηλεκτρολόγος Αϋφαντής', 'ilektrologos-ayfantis'],
  ])('writes "%s" in Latin letters', (name, slug) => {
    expect(StringUtils.slugify(name)).toBe(slug);
  });

  it.each([['\u{1D400}dmin', 'admin'], ['\uFF21PI', 'api'], ['\u{1D6A8}θήνα', 'athina']])('writes the styled letters of "%s" in lower case', (name, slug) => {
    expect(StringUtils.slugify(name)).toBe(slug);
  });
});
