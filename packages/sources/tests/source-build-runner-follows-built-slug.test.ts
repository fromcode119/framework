import { describe, expect, it, vi } from 'vitest';
import { ExtensionScope } from '@fromcode119/core';
import { SourceBuildRunner } from '@sources/packaging/source-build-runner';

/**
 * A repository that renames its extension keeps building through the same source; once a build of the
 * new name succeeds, the source row takes that name, so the Sources screen lists what it really builds.
 */
describe('SourceBuildRunner — a renamed extension renames its source', () => {
  function runner(rows: Array<{ id: number; slug: string; type: string }>) {
    const db = {
      findOne: vi.fn(async (_table: string, where: { slug: string; type: string }) =>
        rows.find((row) => row.slug === where.slug && row.type === where.type) ?? null),
      update: vi.fn(async (_table: string, where: { id: number }, values: { slug: string }) => {
        const row = rows.find((candidate) => candidate.id === where.id);
        if (row) row.slug = values.slug;
      }),
    };
    const instance = new SourceBuildRunner(
      db, { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, 'builds',
      {} as any, {} as any, vi.fn(), () => null, () => 'themes', () => null,
    );
    const follow = (rowSlug: string, builtSlug: string) =>
      (instance as any).followBuiltSlug(rowSlug, ExtensionScope.THEME, builtSlug) as Promise<string>;
    return { db, follow };
  }

  it('re-keys the row to the slug the build produced', async () => {
    const rows = [{ id: 1, slug: 'old-name', type: 'theme' }];
    const { follow } = runner(rows);

    expect(await follow('old-name', 'new-name')).toBe('new-name');
    expect(rows[0].slug).toBe('new-name');
  });

  it('leaves the row alone when the names already match', async () => {
    const rows = [{ id: 1, slug: 'same', type: 'theme' }];
    const { follow, db } = runner(rows);

    expect(await follow('same', 'same')).toBe('same');
    expect(db.update).not.toHaveBeenCalled();
  });

  it('leaves the row alone when another source of that kind already holds the new slug', async () => {
    const rows = [{ id: 1, slug: 'old-name', type: 'theme' }, { id: 2, slug: 'new-name', type: 'theme' }];
    const { follow, db } = runner(rows);

    expect(await follow('old-name', 'new-name')).toBe('old-name');
    expect(db.update).not.toHaveBeenCalled();
  });

  it('a source of ANOTHER kind with the new slug does not block the rename', async () => {
    const rows = [{ id: 1, slug: 'old-name', type: 'theme' }, { id: 2, slug: 'new-name', type: 'plugin' }];
    const { follow } = runner(rows);

    expect(await follow('old-name', 'new-name')).toBe('new-name');
    expect(rows[0].slug).toBe('new-name');
  });
});
