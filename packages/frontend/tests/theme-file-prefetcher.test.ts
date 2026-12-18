import { ThemeFilePrefetcher } from '@fromcode119/document-plan';
import { PagePrefetch } from '@fromcode119/core/client';
import { describe, it, expect } from 'vitest';

describe('ThemeFilePrefetcher.pathsOf', () => {
  const doc = {
    content: [
      { type: 'code', data: { file: 'files/a.txt' } },
      { type: 'cards', data: { files: [{ file: 'files/b.txt' }, { file: '/files/c.txt' }, { file: 'files/a.txt' }] } },
      { type: 'other', data: { file: 'files/d.txt' } },
    ],
  };

  it('reads the declared field of the declared blocks, walking lists, each path once', () => {
    expect(ThemeFilePrefetcher.pathsOf(doc, [{ block: 'code', field: 'file' }, { block: 'cards', field: 'files.file' }]))
      .toEqual(['files/a.txt', 'files/b.txt', 'files/c.txt']);
  });

  it('takes nothing from blocks that are not declared', () => {
    expect(ThemeFilePrefetcher.pathsOf(doc, [{ block: 'missing', field: 'file' }])).toEqual([]);
  });

  it('never takes an address or a path that leaves the theme', () => {
    const risky = { content: [
      { type: 'code', data: { file: 'https://example.com/x.txt' } },
      { type: 'code', data: { file: 'files/../../secret.txt' } },
      { type: 'code', data: { file: 'plain.txt' } },
    ] };
    expect(ThemeFilePrefetcher.pathsOf(risky, [{ block: 'code', field: 'file' }])).toEqual([]);
  });

  it('caps how many files one page reads', () => {
    const many = { content: Array.from({ length: 20 }, (_, i) => ({ type: 'code', data: { file: `files/${i}.txt` } })) };
    expect(ThemeFilePrefetcher.pathsOf(many, [{ block: 'code', field: 'file' }])).toHaveLength(ThemeFilePrefetcher.MAX_FILES);
  });
});

describe('PagePrefetch.fileKey', () => {
  it('keys a file by its path inside the theme', () => {
    expect(PagePrefetch.fileKey('/files/a.txt')).toBe('file:files/a.txt');
  });
});
