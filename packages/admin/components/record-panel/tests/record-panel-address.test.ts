import { describe, expect, it } from 'vitest';
import { RecordPanelAddress } from '@/components/record-panel/record-panel-address';

const collections = [{ slug: 'items', shortSlug: 'items', pluginSlug: 'demo' }];

describe('RecordPanelAddress', () => {
  it('opens only the console\'s own records', () => {
    expect(RecordPanelAddress.entry('/demo/items/3?section=a', collections)).toMatchObject({ path: '/demo/items/3', search: 'section=a', params: { pluginSlug: 'demo', slug: 'items', id: '3' } });
    expect(RecordPanelAddress.entry('/users/people/7', collections)).toMatchObject({ isPerson: true, params: { id: '7' } });
    for (const href of ['https://evil.example/demo/items/3', '//evil.example/items/3', '/demo/report/3', '/demo/items', 'javascript:alert(1)']) {
      expect(RecordPanelAddress.entry(href, collections)).toBeNull();
    }
  });

  it('keeps the page\'s own query and the order the records were opened in', () => {
    const address = RecordPanelAddress.withOpen('/a/b/1', 'section=x&open=/old/one/1', ['/demo/items/3?with.a=b&c=d', '/users/people/7']);
    const search = address.split('?').slice(1).join('?');
    expect(new URLSearchParams(search).get('section')).toBe('x');
    expect(RecordPanelAddress.read(search, collections).map((entry) => entry.href)).toEqual(['/demo/items/3?with.a=b&c=d', '/users/people/7']);
    expect(RecordPanelAddress.withOpen('/a/b/1', 'open=/x/y/1', [])).toBe('/a/b/1');
  });
});
