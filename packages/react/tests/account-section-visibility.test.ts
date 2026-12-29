import { beforeEach, describe, expect, it } from 'vitest';
import { AccountSectionRegistry } from '@react/account/account-section-registry';
import { AccountSectionVisibility } from '@react/account/account-section-visibility';
import { AccountSummaryStore } from '@react/account/account-summary-store';
import { AccountFilesSummary } from '@react/account/account-files-summary';

const panel = (accountSection: Record<string, unknown>) => ({ component: { accountSection }, pluginSlug: 'shop' }) as any;
const sections = () => AccountSectionRegistry.build([
  panel({ key: 'orders', priority: 1 }),
  panel({ key: 'library', priority: 2, whenFilled: true }),
  panel({ key: 'places', priority: 3, whenFilled: true, invite: { labelKey: 'places.label', textKey: 'places.text' } }),
]);
const listed = (active = 'orders') => AccountSectionVisibility.listed(sections(), active).map((section) => section.key);
const invited = () => AccountSectionVisibility.invited(sections()).map((section) => section.key);

describe('AccountSectionVisibility', () => {
  beforeEach(() => AccountSummaryStore.set([]));

  it('lists a section kept for its content only once there is some', () => {
    AccountSummaryStore.set([{ sections: { library: { count: 0, empty: true }, places: { count: 1, empty: false } } }]);
    expect(listed()).toEqual(['orders', 'places']);
    expect(invited()).toEqual([]);
  });

  it('offers an empty section the person can start, and no other', () => {
    AccountSummaryStore.set([{ sections: { library: { empty: true }, places: { empty: true } } }]);
    expect(listed()).toEqual(['orders']);
    expect(invited()).toEqual(['places']);
  });

  it('lists the open section even when it is empty', () => {
    AccountSummaryStore.set([{ sections: { library: { empty: true }, places: { empty: true } } }]);
    expect(listed('library')).toEqual(['orders', 'library']);
  });

  it('keeps a section nobody could tell about, and holds back one whose answer is on its way', () => {
    expect(listed()).toEqual(['orders', 'library', 'places']);
    AccountSummaryStore.await();
    expect(listed()).toEqual(['orders']);
    expect(invited()).toEqual([]);
  });

  it('always lists a section shared with a panel that is not kept for its content', () => {
    const shared = AccountSectionRegistry.build([panel({ key: 'library', whenFilled: true }), panel({ key: 'library' })]);
    AccountSummaryStore.set([{ sections: { library: { empty: true } } }]);
    expect(AccountSectionVisibility.listed(shared, '')).toHaveLength(1);
  });
});

describe('AccountFilesSummary', () => {
  const source = (key: string, loadFiles: () => Promise<any[]>) => ({ component: { fileSource: { key }, loadFiles } }) as any;
  const context = { namespace: () => null, api: { get: async () => ({ data: [] }) }, t: (key: string) => key, record: () => null } as any;
  const files = async () => [{ title: 'Book', files: [{ id: '1', name: 'a.pdf', href: '/a' }, { id: '2', name: 'b.pdf', href: '/b' }] }];
  const down = async () => { throw new Error('down'); };

  it('counts the files of every source', async () => {
    expect(await AccountFilesSummary.load([source('a', files)], context)).toEqual({ sections: { files: { count: 2, empty: false } } });
    expect(await AccountFilesSummary.load([source('a', async () => [])], context)).toEqual({ sections: { files: { count: 0, empty: true } } });
  });

  it('never calls the section empty when a source failed', async () => {
    expect(await AccountFilesSummary.load([source('a', down)], context)).toBeNull();
    expect(await AccountFilesSummary.load([source('a', down), source('b', files)], context)).toEqual({ sections: { files: { count: 2, empty: false } } });
  });
});
