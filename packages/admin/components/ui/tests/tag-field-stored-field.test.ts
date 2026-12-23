import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('@/lib/api', () => ({ AdminApi: { get: (...a: unknown[]) => get(...a), post: vi.fn() } }));
vi.mock('@/lib/admin-services', () => ({
  AdminServices: { getInstance: () => ({ localization: { resolveLabelText: (doc: any) => doc?.title ?? '' } }) },
}));

import { TagFieldDataService } from '@/components/ui/tag-field/data-service';

/**
 * A relationship keeps a record's id. A text field that points at a record keeps the value it names: its
 * readers look the record up by that short name, and an id written there finds nothing.
 */
describe('what a tag field stores for a source record', () => {
  const record = { id: 7, slug: 'first-course', title: 'First course' };
  beforeEach(() => get.mockReset());

  async function suggested(props: Record<string, unknown>) {
    get.mockResolvedValue({ docs: [record] });
    let options: any[] = [];
    await TagFieldDataService.fetchSuggestions({
      props: { value: [], onChange: () => {}, sourceCollection: 'alpha-items', sourceField: 'slug', ...props } as any,
      inputValue: 'fir', sourceUnavailableMessage: '', tags: [],
      setSuggestions: (next) => { options = next; }, setSourceUnavailable: () => {}, setSourceUnavailableWithSuggestions: () => {}, mergeLabels: () => {},
    });
    return options;
  }

  it('is the id for a relationship and the named field otherwise', async () => {
    expect(await suggested({})).toEqual([{ label: 'First course', value: '7' }]);
    expect(await suggested({ storedField: 'slug' })).toEqual([{ label: 'First course', value: 'first-course' }]);
  });

  it('finds the title of a stored short name made of digits by that name, not by id', async () => {
    get.mockResolvedValue({ docs: [{ ...record, slug: '2026' }] });
    let labels: Record<string, string> = {};
    await TagFieldDataService.fetchLabels({
      props: { value: ['2026'], onChange: () => {}, sourceCollection: 'alpha-items', sourceField: 'slug', storedField: 'slug' } as any,
      tags: ['2026'], labels: {}, sourceUnavailableMessage: '', setSourceUnavailable: () => {}, mergeLabels: (next) => { labels = next; },
    });
    expect(labels).toEqual({ '2026': 'First course' });
    expect(get.mock.calls.every(([url]) => String(url).includes('slug=2026'))).toBe(true);
  });
});
