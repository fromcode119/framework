import { describe, expect, it } from 'vitest';
import { DefaultLocaleOnlyPaths } from '@core/utils/default-locale-only-paths';

describe('DefaultLocaleOnlyPaths', () => {
  it('reads prefixes from commas or lines, normalising slashes and dropping the bare root', () => {
    expect(DefaultLocaleOnlyPaths.parse(' /blog/ , news\n/blog\n/\n')).toEqual(['/blog', '/news']);
    expect(DefaultLocaleOnlyPaths.parse('')).toEqual([]);
    expect(DefaultLocaleOnlyPaths.parse(undefined)).toEqual([]);
  });

  it('matches the prefix and what lies under it, never a longer sibling', () => {
    const prefixes = DefaultLocaleOnlyPaths.parse('/blog');
    expect(DefaultLocaleOnlyPaths.matches('/blog', prefixes)).toBe(true);
    expect(DefaultLocaleOnlyPaths.matches('/blog/', prefixes)).toBe(true);
    expect(DefaultLocaleOnlyPaths.matches('/blog/post-1?x=1', prefixes)).toBe(true);
    expect(DefaultLocaleOnlyPaths.matches('blog/post-1', prefixes)).toBe(true);
    expect(DefaultLocaleOnlyPaths.matches('/blogger', prefixes)).toBe(false);
    expect(DefaultLocaleOnlyPaths.matches('/about/blog', prefixes)).toBe(false);
    expect(DefaultLocaleOnlyPaths.matches('/', prefixes)).toBe(false);
  });

  it('matches nothing when no prefix is listed', () => {
    expect(DefaultLocaleOnlyPaths.matches('/blog/x', [])).toBe(false);
  });
});
