import { describe, expect, it, vi } from 'vitest';
import { Sql } from '@fromcode119/database';
import { QueryHelper } from '@api/services/query-helper';

/**
 * A list filtered by a relationship (`?authorId=3`) compared the jsonb column with the text '3', which
 * no row ever equals — the column holds 3 or "3" — so the filtered list was always empty. It is now
 * matched as text against every spelling the id can be stored in, like a search by a related name.
 */
describe('a list filtered by a relationship field', () => {
  const texts = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    if (!value || typeof value !== 'object') return [];
    return Object.values(value).flatMap(texts);
  };

  it('matches the related id in any spelling, and keeps a plain field an equality', () => {
    const db = { eq: vi.fn(() => 'status-equals'), and: (...chunks: unknown[]) => chunks, or: (...chunks: unknown[]) => chunks } as any;
    const collection = { slug: 'posts', fields: [{ name: 'authorId', type: 'relationship' }, { name: 'status', type: 'select' }] } as any;
    const table = { authorId: Sql.identifier('author_id'), status: 'status-column' };
    const chunks = QueryHelper.buildWhereClause(db, collection, table, { authorId: '3', status: 'sent' }) as unknown[];
    expect(db.eq).toHaveBeenCalledTimes(1);
    expect(db.eq).toHaveBeenCalledWith('status-column', 'sent');
    const relationship = texts(chunks.find((chunk) => chunk !== 'status-equals')).join(' ');
    expect(relationship).toContain('AS TEXT) IN (');
    expect(relationship).not.toMatch(/REAL|NUMERIC/);
    for (const spelling of ['3', '3.0', '"3"']) expect(texts(chunks).includes(spelling)).toBe(true);
  });
});
