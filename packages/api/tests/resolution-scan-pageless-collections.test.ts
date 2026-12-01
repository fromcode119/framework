import { describe, expect, it } from 'vitest';
import { ResolutionCollectionScanService } from '@api/services/helpers/resolution-collection-scan-service';

/** A readable collection with a slug is not a set of pages when it declares `admin.preview: false`. */
describe('route resolution and collections whose records are not pages', () => {
  const menus = { slug: 'menus', admin: { preview: false }, access: { read: () => true } };

  it('resolves no address to such a record: bare slug, custom permalink or /<collection>/<slug>', async () => {
    const asked: string[] = [];
    const service = new ResolutionCollectionScanService(
      { findOne: async () => null },
      { find: async (collection: { slug: string }) => { asked.push(collection.slug); return { docs: [{ id: 1, slug: 'footer' }] }; } } as any,
      { getCollectionFlags: () => ({ hasSlug: true, hasCustomPermalink: true }) } as any,
    );
    const context = {
      entries: [{ collection: menus, pluginSlug: 'plugin-a' }],
      pathCandidates: ['menus/footer'], slugCandidates: ['footer'], pathSegments: ['menus', 'footer'], structureSegments: [':slug'],
      withLocale: (query: Record<string, unknown>) => query,
      options: { user: null, preview: false },
      presentSlug: (doc: unknown) => doc, presentCustom: (doc: unknown) => doc,
    } as any;

    expect(await service.scanPriority(context)).toBeNull();
    expect(await service.scanStructure(context)).toBeNull();
    expect(asked).toEqual([]);
  });
});
