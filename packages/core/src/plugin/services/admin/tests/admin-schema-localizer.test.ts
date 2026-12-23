import { describe, expect, it } from 'vitest';
import { I18nManager } from '@core/i18n/i18n-manager';
import { AdminSchemaLocalizer } from '@core/plugin/services/admin/admin-schema-localizer';

/** A plugin's admin text in the console's language, from the plugin's own dictionary, literal otherwise. */
describe('AdminSchemaLocalizer', () => {
  const dictionary: Record<string, string> = {
    'shop.admin.label': 'Магазин',
    'shop.admin.description': 'Каталог, колички и поръчки.',
    'shop.admin.category': 'Търговия',
    'shop.admin.collections.catalog.fields.leadMin.emptyMeans.standardDispatchMinDays': 'не се показва срок за доставка.',
    'shop.admin.groups.e-commerce-catalog': 'Каталог',
    'shop.admin.menu.overview': 'Преглед',
    'shop.admin.collections.catalog.label': 'Продукти',
    'shop.admin.collections.catalog.fields.name.label': 'Име',
    'shop.admin.collections.catalog.fields.status.options.draft': 'Чернова',
    'shop.admin.collections.catalog.fields.variants.fields.sku.label': 'Код',
    'shop.admin.collections.catalog.tabs.pricing': 'Цени',
    'shop.admin.collections.catalog.sections.stock-and-shipping.label': 'Наличност и доставка',
    'shop.admin.settings.tabs.checkout': 'Поръчване',
    'shop.admin.settings.fields.orderNumberPrefix.description': 'Пред номера.',
    'shop.admin.collections.catalog.fields.history.keyLabels.changedBy': 'Променено от',
    'shop.admin.collections.catalog.fields.history.valueLabels.pending': 'Чакаща',
  };
  const localizer = new AdminSchemaLocalizer((plugin, key) => dictionary[`${plugin}.${key}`] || '');

  it("translates a field another plugin added from that plugin's dictionary, not the owner's", () => {
    const words = { ...dictionary, 'seo.admin.extendedFields.ogTitle.label': 'OG заглавие', 'seo.admin.extendedFields.ogTitle.description': 'Заглавие за социалните мрежи.' };
    const out = new AdminSchemaLocalizer((plugin, key) => words[`${plugin}.${key}`] || '').collection('shop', {
      slug: 'shop-products',
      shortSlug: 'catalog',
      fields: [
        { name: 'name', label: 'Product Name' },
        { name: 'ogTitle', label: 'OG Title', extendedBy: 'seo', admin: { description: 'Open Graph title.' } },
        { name: 'canonicalUrl', label: 'Canonical URL', extendedBy: 'seo' },
      ],
    });
    expect(out.fields.map((field: any) => field.label)).toEqual(['Име', 'OG заглавие', 'Canonical URL']);
    expect(out.fields[1].admin.description).toBe('Заглавие за социалните мрежи.');
    expect(out.fields[1].extendedBy).toBe('seo');
  });

  it('translates the note under a row whose value is not the shape the runtime accepts', () => {
    const words = { ...dictionary, 'shop.admin.collections.catalog.fields.videos.fields.url.label': 'Връзка', 'shop.admin.collections.catalog.fields.videos.fields.url.patternNote': 'Не е връзка, която плеърът приема.' };
    const out = new AdminSchemaLocalizer((plugin, key) => (words as Record<string, string>)[`${plugin}.${key}`] || '').collection('shop', {
      slug: 'shop-products',
      shortSlug: 'catalog',
      fields: [
        {
          name: 'videos',
          label: 'Videos',
          fields: [{ name: 'url', label: 'Link', admin: { pattern: '^https?://', patternNote: 'Not a link the player accepts.' } }],
          admin: { layout: 'table' },
        },
      ],
    });
    const url = out.fields[0].fields[0];
    expect([url.label, url.admin.patternNote, url.admin.pattern]).toEqual(['Връзка', 'Не е връзка, която плеърът приема.', '^https?://']);
  });

  it('translates what a number field says for a stored 0', () => {
    const words = { ...dictionary, 'shop.admin.collections.catalog.fields.usageLimit.zeroLabel': 'Без лимит' };
    const out = new AdminSchemaLocalizer((plugin, key) => (words as Record<string, string>)[`${plugin}.${key}`] || '').collection('shop', {
      slug: 'shop-products', shortSlug: 'catalog',
      fields: [{ name: 'usageLimit', type: 'number', label: 'Usage Limit', admin: { zeroLabel: 'No limit' } }],
    });
    expect(out.fields[0].admin.zeroLabel).toBe('Без лимит');
  });

  it("translates the related-records panel's title and empty hint", () => {
    const words = { ...dictionary, 'shop.admin.collections.catalog.recordLinks.title': 'Свързани записи' };
    const out = new AdminSchemaLocalizer((plugin, key) => (words as Record<string, string>)[`${plugin}.${key}`] || '').collection('shop', {
      slug: 'shop-products', shortSlug: 'catalog', fields: [],
      admin: { recordLinks: { kind: 'k', keys: { orderNumber: 'orderNumber' }, title: 'Related records', emptyHint: 'Nothing linked yet.' } },
    });
    expect([out.admin.recordLinks.title, out.admin.recordLinks.emptyHint, out.admin.recordLinks.kind]).toEqual(['Свързани записи', 'Nothing linked yet.', 'k']);
  });

  it('translates a collection, its fields, options, sub-fields and tabs', () => {
    const out = localizer.collection('shop', {
      slug: 'shop-products',
      shortSlug: 'catalog',
      displayName: 'Product Catalog',
      admin: { tabs: [{ name: 'pricing', label: 'Pricing' }, { name: 'seo', label: 'SEO' }] },
      fields: [
        { name: 'name', label: 'Product Name', admin: { description: 'Shown to shoppers.', section: 'Stock and Shipping' } },
        { name: 'status', label: 'Status', options: [{ label: 'Draft', value: 'draft' }, { label: 'Published', value: 'published' }] },
        { name: 'variants', label: 'Variants', fields: [{ name: 'sku', label: 'SKU' }] },
      ],
    });
    expect(out.displayName).toBe('Продукти');
    expect(out.admin.tabs.map((tab: any) => tab.label)).toEqual(['Цени', 'SEO']);
    expect(out.fields[0].label).toBe('Име');
    expect(out.fields[0].admin.description).toBe('Shown to shoppers.');
    expect(out.fields[0].admin.section).toBe('Наличност и доставка');
    expect(out.fields[1].options.map((option: any) => option.label)).toEqual(['Чернова', 'Published']);
    expect(out.fields[2].fields[0].label).toBe('Код');
  });

  it("translates what an option says it does before it is chosen, and adds nothing to an option that says nothing", () => {
    const words = { ...dictionary, 'shop.admin.collections.catalog.fields.status.confirm.archived': 'Изчезва от витрината.' };
    const out = new AdminSchemaLocalizer((plugin, key) => (words as Record<string, string>)[`${plugin}.${key}`] || '').collection('shop', {
      slug: 'shop-products', shortSlug: 'catalog',
      fields: [{ name: 'status', options: [{ label: 'Draft', value: 'draft' }, { label: 'Archived', value: 'archived', confirm: 'Leaves the storefront.' }] }],
    });
    expect(out.fields[0].options[1].confirm).toBe('Изчезва от витрината.');
    expect('confirm' in out.fields[0].options[0]).toBe(false);
  });

  it('names the keys a structured field prints from the dictionary alone, with nothing listed in the schema', () => {
    const block = (plugin: string, key: string) => Object.fromEntries(Object.entries(dictionary)
      .filter(([name]) => name.startsWith(`${plugin}.${key}.`))
      .map(([name, text]) => [name.slice(`${plugin}.${key}.`.length), text]));
    const out = new AdminSchemaLocalizer((plugin, key) => dictionary[`${plugin}.${key}`] || '', block).collection('shop', {
      slug: 'shop-products',
      shortSlug: 'catalog',
      fields: [{ name: 'history', admin: { component: 'StructuredReadOnlyField' } }, { name: 'name' }],
    });
    expect(out.fields[0].admin.keyLabels).toEqual({ changedBy: 'Променено от' });
    expect(out.fields[0].admin.valueLabels).toEqual({ pending: 'Чакаща' });
    expect(out.fields[1].admin).toBeUndefined();
  });

  it("translates what an empty table cell means, and leaves a column that declares none alone", () => {
    const words = { 'shop.admin.collections.catalog.fields.variants.tableEmpty.stock': 'От продукта' };
    const out = new AdminSchemaLocalizer((plugin, key) => (words as Record<string, string>)[`${plugin}.${key}`] || '').collection('shop', {
      slug: 'shop-products',
      shortSlug: 'catalog',
      fields: [{ name: 'variants', admin: { tableLayout: [{ key: 'sku' }, { key: 'stock', empty: 'From the product' }] } }],
    });
    expect(out.fields[0].admin.tableLayout).toEqual([{ key: 'sku' }, { key: 'stock', empty: 'От продукта' }]);
  });

  it('leaves text a dictionary lacks exactly as declared, and adds nothing that was not declared', () => {
    const field = { name: 'sku', type: 'text' };
    const out = new AdminSchemaLocalizer(() => '').collection('other', { slug: 'x', fields: [field] });
    expect(out.fields[0]).toEqual({ ...field, label: undefined, placeholder: undefined });
    expect(out.displayName).toBeUndefined();
  });

  it('translates a settings schema', () => {
    const out = localizer.settings('shop', {
      tabs: [{ id: 'checkout', label: 'Checkout' }],
      fields: [{ name: 'orderNumberPrefix', label: 'Order Number Prefix', admin: { description: 'Before the number.' } }],
    });
    expect(out.tabs[0].label).toBe('Поръчване');
    expect(out.fields[0].label).toBe('Order Number Prefix');
    expect(out.fields[0].admin.description).toBe('Пред номера.');
  });

  it('fills a translated description with the values the schema declares for it', () => {
    const words: Record<string, string> = { 'meta.admin.settings.fields.appId.description': 'Добавете този адрес: {{redirectUri}} ({{missing}})' };
    const out = new AdminSchemaLocalizer((plugin, key) => words[`${plugin}.${key}`] || '').settings('meta', {
      fields: [
        { name: 'appId', admin: { description: 'Add this address: https://p.example/cb', descriptionValues: { redirectUri: 'https://p.example/cb' } } },
        { name: 'other', admin: { description: 'Keeps {{redirectUri}} as written.' } },
      ],
    });
    expect(out.fields[0].admin.description).toBe('Добавете този адрес: https://p.example/cb ({{missing}})');
    expect(out.fields[1].admin.description).toBe('Keeps {{redirectUri}} as written.');
  });

  it('translates plugin menu entries and groups, and leaves the framework\'s own to the console', () => {
    const out = localizer.menu([
      { label: 'Dashboard', path: '/', pluginSlug: 'system', group: 'Core' },
      { label: 'Shop', isGroup: true, pluginSlug: 'shop', group: 'E-commerce Catalog', path: '/shop', children: [
        { label: 'Overview', path: '/shop', pluginSlug: 'shop', group: 'E-commerce Catalog' },
        { label: 'Product Catalog', path: '/shop/catalog', pluginSlug: 'shop', group: 'E-commerce Catalog' },
        { label: 'Reports', path: '/shop/reports', pluginSlug: 'shop' },
      ] },
    ], () => 'Shop');
    expect(out[0]).toEqual({ label: 'Dashboard', path: '/', pluginSlug: 'system', group: 'Core' });
    expect(out[1].label).toBe('Магазин');
    expect(out[1].group).toBe('Каталог');
    expect(out[1].groupKey).toBe('e-commerce-catalog');
    expect(out[1].children.map((child: any) => child.label)).toEqual(['Преглед', 'Продукти', 'Reports']);
  });

  it('names a collection list in the menu by its collection key, though its path is lower-cased', () => {
    const words = { ...dictionary, 'shop.admin.collections.deliverySlots.label': 'Часове за доставка' };
    const out = new AdminSchemaLocalizer((plugin, key) => (words as Record<string, string>)[`${plugin}.${key}`] || '').menu([
      { label: 'Delivery Slots', path: '/shop/deliveryslots', pluginSlug: 'shop', collectionKey: 'deliverySlots' },
    ], () => 'Shop');
    expect(out[0].label).toBe('Часове за доставка');
  });

  it('translates a plugin\'s name, description and category for the plugin list', () => {
    const out = localizer.manifest('shop', { slug: 'shop', name: 'Shop', description: 'Catalog, carts and orders.', category: 'commerce', version: '1.0.0' });
    expect(out).toEqual({ slug: 'shop', name: 'Магазин', description: 'Каталог, колички и поръчки.', category: 'Търговия', version: '1.0.0' });
    expect(new AdminSchemaLocalizer(() => '').manifest('other', { name: 'Other' })).toEqual({ name: 'Other', description: undefined });
  });

  it('translates what an empty field means, per fallback rule', () => {
    const out = localizer.collection('shop', {
      slug: 'shop-products', shortSlug: 'catalog',
      fields: [{ name: 'leadMin', admin: { fallback: [{ settingKey: 'standardDispatchMinDays', emptyMeans: 'no delivery window is shown.' }, { settingKey: 'other', emptyMeans: 'kept.' }] } }],
    });
    expect(out.fields[0].admin.fallback.map((rule: any) => rule.emptyMeans)).toEqual(['не се показва срок за доставка.', 'kept.']);
  });

  it('translates a placeholder declared under admin (relationship and tag fields)', () => {
    const words = { ...dictionary, 'shop.admin.collections.catalog.fields.related.placeholder': 'Търсете продукти по име…' };
    const out = new AdminSchemaLocalizer((plugin, key) => words[`${plugin}.${key}`] || '').collection('shop', {
      slug: 'shop-products', shortSlug: 'catalog',
      fields: [{ name: 'related', label: 'Related', type: 'relationship', admin: { placeholder: 'Search products by name...' } }],
    });
    expect(out.fields[0].admin.placeholder).toBe('Търсете продукти по име…');
  });

  it('shows a settings text by its own key when the conventional one is missing', () => {
    const i18n = new I18nManager();
    i18n.registerTranslations('en', 'shop', { settings: { days: 'Days to wait' }, other: { note: 'Kept' } });
    i18n.registerTranslations('bg', 'shop', { settings: { days: 'Дни изчакване' }, other: { note: 'Пазено' } });
    const localizer = new AdminSchemaLocalizer(() => '', undefined, (plugin, english) => i18n.settingText(plugin, english, 'bg'));
    const out = localizer.settings('shop', { fields: [{ name: 'days', label: 'Days to wait' }, { name: 'note', label: 'Kept' }] });
    expect(out.fields.map((field: any) => field.label)).toEqual(['Дни изчакване', 'Kept']);
  });
});
