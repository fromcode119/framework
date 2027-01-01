import { SearchWords } from '@/lib/search-words';
import { PaletteSearch } from '@/app/services/palette-search';

/** "вижда кой" found nothing while "Кой какво вижда" stood in the menu: the search looked for the whole phrase. */
describe('SearchWords', () => {
  it('finds a name by its words in any order, and only when it holds them all', () => {
    expect(new SearchWords(' вижда  КОЙ ').in('Кой какво вижда')).toBe(true);
    expect(new SearchWords('кой плаща').in('Кой какво вижда')).toBe(false);
    expect(new SearchWords('').in('Кой какво вижда')).toBe(true);
  });
});

describe('PaletteSearch', () => {
  const sources = { menus: { site: null, platform: null }, collections: [], siteMount: '', platformMount: '/platform',
    siteRows: [{ path: '/shop', label: 'Shop', children: [{ path: '/shop/orders', label: 'Open orders' }] }] };

  it('finds a page whose words are spread over its name and its section, the page so named first', () => {
    const rows = PaletteSearch.pages({ ...sources, siteRows: [...sources.siteRows, { path: '/all', label: 'Shop orders' }] } as any, 'orders shop');
    expect(rows.map((row) => row.path)).toEqual(['/all', '/shop/orders']);
  });

  it('finds a feature by its name and opens its own choice', () => {
    const features = [{ id: 'plugin:letters:notes', name: 'Gift notes', owner: { name: 'Letters' } }] as any;
    expect(PaletteSearch.features(features, 'notes gift', '').map((row) => row.path)).toEqual(['/settings/who-sees-what?feature=plugin%3Aletters%3Anotes']);
    expect(PaletteSearch.features(features, '', '')).toEqual([]);
  });
});
