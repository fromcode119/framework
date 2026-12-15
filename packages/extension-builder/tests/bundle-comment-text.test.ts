import * as esbuild from 'esbuild';
import { describe, expect, it } from 'vitest';
import { BundleCommentText } from '../src/compile/bundle-comment-text';

describe('BundleCommentText', () => {
  it('makes comments plain, character for character, and leaves the code alone', async () => {
    const code = '// Вие — „двамата“ → тук\nconst a = "\\u0412"; /* 🙂 */ const b = `x`;\n';
    const plain = await BundleCommentText.plain(code, esbuild);
    expect(plain).not.toMatch(/[^\u0000-ÿ]/);
    expect(plain).toHaveLength(code.length);
    expect(plain.split('\n')[1]).toBe('const a = "\\u0412"; /* ?? */ const b = `x`;');
  });

  it('keeps the bundle as it was when such a character is part of the code', async () => {
    for (const code of ['const a = "Вие"; // —\n', 'const a = /[А-Я]/; // —\n', 'const a = tag`Вие`; // —\n']) {
      expect(await BundleCommentText.plain(code, esbuild)).toBe(code);
    }
  });
});
