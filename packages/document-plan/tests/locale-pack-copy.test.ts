import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LocalePackCopy } from '../src';

describe('LocalePackCopy', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'locale-pack-copy-'));
  writeFileSync(path.join(dir, 'en.json'), JSON.stringify({ a: { title: 'Sign in', only: 'English only' } }));
  writeFileSync(path.join(dir, 'bg.json'), JSON.stringify({ a: { title: 'Вход' } }));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const copy = LocalePackCopy.fromDirectory(dir);

  it('looks a key up in the locale, then English, then answers the key', () => {
    expect(copy.t('bg-BG', 'a.title')).toBe('Вход');
    expect(copy.t('bg', 'a.only')).toBe('English only');
    expect(copy.t('fr', 'a.title')).toBe('Sign in');
    expect(copy.t('en', 'a.missing')).toBe('a.missing');
    expect(copy.t('en', 'a')).toBe('a');
  });
});
