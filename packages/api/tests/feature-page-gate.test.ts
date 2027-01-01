import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoreServices, PluginState, SystemConstants } from '@fromcode119/core';
import { FeaturePageGate } from '@api/services/features/feature-page-gate';
import { QueryHelper } from '@api/services/query-helper';
import { SitePageContracts } from '@api/services/features/site-page-contracts';

/** A site with one made-up extension whose page, records and block belong to a feature open to account 7 only. */
class GatedSite {
  static readonly PAGES: any = { slug: 'pages', shortSlug: 'pages', fields: ['slug', 'customPermalink', 'recipe'].map((name) => ({ name, type: 'text' })) };
  static readonly SAMPLES: any = { slug: 'fcp_sample_items', shortSlug: 'items', fields: [{ name: 'slug', type: 'text' }] };

  static readonly PAGE = { feature: 'trial', pluginSlug: 'sample', effectiveSlug: '/account/trial', effectiveAliases: ['/trial-start'], effectiveRecipe: 'sample.trial' };
  static readonly DETAIL = { feature: 'trial', pluginSlug: 'sample', effectiveSlug: '/items/:slug', recordCollection: 'items' };

  /** `stored`: the rows of the collection as the database holds them. */
  static gate(contracts: any[], stored: any[] = []): FeaturePageGate {
    vi.spyOn(CoreServices, 'getInstance').mockReturnValue({ defaultPageContractResolution: { resolveAll: () => contracts } } as any);
    const rule = { feature_id: 'plugin:sample:trial', audience: JSON.stringify({ kind: 'people', members: ['7'] }), previous: JSON.stringify({ kind: 'nobody', members: [] }), name: 'Trial', owner_name: 'Sample', updated_at: '2026-01-01' };
    const features = [{ key: 'trial', name: 'Trial', starts: 'nobody', blocks: ['sample.trial-block'] }];
    const manager: any = {
      db: {
        find: async (table: unknown) => (table === SystemConstants.TABLE.FEATURE_RULES ? [rule] : stored),
        findOne: async (table: unknown, where: any) => (table === SystemConstants.TABLE.FEATURE_RULES ? rule : stored.find((row) => row.id === where.id) ?? null),
      },
      getPlugins: () => [{ state: PluginState.ACTIVE, manifest: { slug: 'sample', name: 'Sample', features } }],
      themeManager: { getActiveThemeManifest: () => null },
      registeredCollections: new Map([
        ['pages', { pluginSlug: 'system', collection: GatedSite.PAGES }],
        ['fcp_sample_items', { pluginSlug: 'sample', collection: GatedSite.SAMPLES }],
      ]),
    };
    return new FeaturePageGate(manager, new SitePageContracts({ getActiveThemeDefaultPageContractOverrides: async () => [] } as any));
  }
}

describe('FeaturePageGate', () => {
  afterEach(() => vi.restoreAllMocks());
  const page = (doc: any) => ({ type: 'pages', plugin: 'system', doc });

  it('opens the page to the chosen account and to nobody else, at every address it answers on', async () => {
    const gate = GatedSite.gate([GatedSite.PAGE]);
    const doc = { id: 1, slug: 'trial' };
    for (const path of ['/account/trial', '/trial-start', '/trial']) {
      expect(await gate.apply(path, page(doc), { id: 7 }), path).toEqual(page(doc));
      expect(await gate.apply(path, page(doc), { id: 8 }), path).toBeNull();
      expect(await gate.apply(path, page(doc), undefined), path).toBeNull();
    }
    expect(await gate.apply('/moved', page({ id: 1, slug: 'other', customPermalink: '/account/trial' }), undefined)).toBeNull();
  });

  it('closes a page no collection holds by its address', async () => {
    expect(await GatedSite.gate([GatedSite.PAGE]).apply('/account/trial', { type: 'design', plugin: 'sample', doc: { id: 0 } }, undefined)).toBeNull();
  });

  it('leaves the site\'s other pages alone', async () => {
    const other = page({ id: 2, slug: 'about' });
    expect(await GatedSite.gate([GatedSite.PAGE]).apply('/about', other, undefined)).toEqual(other);
  });

  it('closes the feature\'s records on any address, unless an open page of the plugin serves them there', async () => {
    const record = { type: 'items', plugin: 'sample', doc: { id: 5, slug: 'one' } };
    expect(await GatedSite.gate([GatedSite.DETAIL]).apply('/one', record, undefined)).toBeNull();
    const open = { pluginSlug: 'sample', effectiveSlug: '/shop/:slug', recordCollection: 'items' };
    const both = GatedSite.gate([GatedSite.DETAIL, open]);
    expect(await both.apply('/shop/one', record, undefined)).toEqual(record);
    expect(await both.apply('/items/one', record, undefined)).toBeNull();
  });

  it('knows the page by the slug it was stored with, in whichever language it is read', async () => {
    const stored = [{ id: 1, slug: JSON.stringify({ en: 'trial', bg: 'proba' }) }, { id: 2, slug: 'about' }];
    const gate = GatedSite.gate([GatedSite.PAGE], stored);
    expect(await gate.apply('/proba', page({ id: 1, slug: 'proba' }), { id: 8 })).toBeNull();
    expect(await gate.apply('/proba', page({ id: 1, slug: 'proba' }), { id: 7 })).not.toBeNull();
    expect(await gate.apply('/about', page({ id: 2, slug: 'about' }), undefined)).not.toBeNull();
    expect(await gate.keepsBack(GatedSite.PAGES, stored[0], undefined)).toBe(true);
    expect(await gate.keepsBack(GatedSite.PAGES, stored[1], undefined)).toBe(false);
  });

  it('leaves the closed page out of the query itself, so rows, total and search agree', async () => {
    const gate = GatedSite.gate([GatedSite.PAGE, GatedSite.DETAIL], [{ id: 1, slug: 'trial' }, { id: 2, slug: 'about' }]);
    const clause = (collection: any, user: unknown) => gate.readClause(collection, QueryHelper.getVirtualTable(collection), user);
    expect(await clause(GatedSite.PAGES, { id: 7 })).toBeUndefined();
    expect(inspect(await clause(GatedSite.PAGES, undefined), { depth: 6 })).toContain('NOT IN');
    expect(inspect(await clause(GatedSite.SAMPLES, undefined), { depth: 6 })).toContain('1 = 0');
    expect(await GatedSite.gate([]).readClause(GatedSite.PAGES, QueryHelper.getVirtualTable(GatedSite.PAGES), undefined)).toBeUndefined();
  });

  it('takes the closed blocks out, wherever they are nested', async () => {
    const gate = GatedSite.gate([GatedSite.PAGE]);
    const docs = [{ id: 2, slug: 'about', content: [{ type: 'text' }, { type: 'columns', data: { columns: [[{ type: 'sample.trial-block' }, { type: 'image' }]] } }] }];
    expect(await gate.withoutClosedBlocks(docs, { id: 7 })).toEqual(docs);
    expect(await gate.withoutClosedBlocks(docs, undefined)).toEqual([
      { id: 2, slug: 'about', content: [{ type: 'text' }, { type: 'columns', data: { columns: [[{ type: 'image' }]] } }] },
    ]);
  });
});
