import { afterEach, describe, expect, it, vi } from 'vitest';
import { DynamicPageResolver } from '@/lib/dynamic-page-resolver';
import { FrontendLocaleService } from '@/lib/frontend-locale-service';
import { LocaleUrlStrategy } from '@fromcode119/core/client';
import { LocaleAlternateLinks } from '@/lib/locale-alternate-links';

describe('LocaleAlternateLinks.links', () => {
  it('prefixes every non-default locale on the path strategy and keeps the bare path as x-default', () => {
    expect(LocaleAlternateLinks.links('https://shop.example', '/services', LocaleUrlStrategy.PATH, ['bg', 'en'], 'bg')).toEqual({
      bg: 'https://shop.example/services',
      en: 'https://shop.example/en/services',
      'x-default': 'https://shop.example/services',
    });
  });

  it('addresses the home page by the bare locale prefix', () => {
    expect(LocaleAlternateLinks.links('https://shop.example', '/', LocaleUrlStrategy.PATH, ['en', 'bg'], 'en')).toEqual({
      en: 'https://shop.example/',
      bg: 'https://shop.example/bg',
      'x-default': 'https://shop.example/',
    });
  });

  it('uses the locale query on the query strategy', () => {
    expect(LocaleAlternateLinks.links('https://shop.example', 'about', LocaleUrlStrategy.QUERY, ['bg', 'en'], 'bg').en)
      .toBe('https://shop.example/about?locale=en');
  });
});

describe('LocaleAlternateLinks.canonical', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const site = (strategy: LocaleUrlStrategy) => {
    vi.spyOn(DynamicPageResolver, 'getLocaleRoutingConfig').mockResolvedValue({ strategy, enabledLocales: new Set(['en', 'bg']) });
    vi.spyOn(FrontendLocaleService, 'readDefaultLocale').mockResolvedValue('en');
    vi.spyOn(DynamicPageResolver, 'readSettingValue').mockResolvedValue('');
  };

  it('names the page in the language it is read in', async () => {
    site(LocaleUrlStrategy.PATH);
    expect(await LocaleAlternateLinks.canonical('https://shop.example/', 'bg')).toBe('https://shop.example/bg');
    expect(await LocaleAlternateLinks.canonical('https://shop.example/terms', 'bg')).toBe('https://shop.example/bg/terms');
  });

  it('leaves the default language and an address already naming a language alone', async () => {
    site(LocaleUrlStrategy.PATH);
    expect(await LocaleAlternateLinks.canonical('https://shop.example/terms', 'en')).toBe('https://shop.example/terms');
    expect(await LocaleAlternateLinks.canonical('https://shop.example/bg/terms', 'bg')).toBe('https://shop.example/bg/terms');
  });
});

describe('paths published in the default language only', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const site = (strategy: LocaleUrlStrategy, onlyPaths: string) => {
    vi.spyOn(DynamicPageResolver, 'getLocaleRoutingConfig').mockResolvedValue({ strategy, enabledLocales: new Set(['en', 'nl']) });
    vi.spyOn(FrontendLocaleService, 'readDefaultLocale').mockResolvedValue('en');
    vi.spyOn(DynamicPageResolver, 'readSettingValue').mockResolvedValue(onlyPaths);
  };

  it.each([LocaleUrlStrategy.PATH, LocaleUrlStrategy.QUERY])('gives a listed path no alternates and keeps its canonical (%s)', async (strategy) => {
    site(strategy, '/blog');
    expect(await LocaleAlternateLinks.build('/blog/post', 'https://shop.example/blog/post')).toBeUndefined();
    expect(await LocaleAlternateLinks.canonical('https://shop.example/blog/post', 'nl')).toBe('https://shop.example/blog/post');
  });

  it('keeps alternates for a path outside the prefix, including /blogger', async () => {
    site(LocaleUrlStrategy.PATH, '/blog');
    expect(await LocaleAlternateLinks.build('/blogger', 'https://shop.example/blogger')).toMatchObject({ nl: 'https://shop.example/nl/blogger' });
    expect(await LocaleAlternateLinks.canonical('https://shop.example/blogger', 'nl')).toBe('https://shop.example/nl/blogger');
  });

  it('changes nothing while the setting is empty', async () => {
    site(LocaleUrlStrategy.PATH, '');
    expect(await LocaleAlternateLinks.build('/blog/post', 'https://shop.example/blog/post')).toMatchObject({ nl: 'https://shop.example/nl/blog/post' });
    expect(await LocaleAlternateLinks.isDefaultLocaleOnly('/blog/post')).toBe(false);
  });
});
