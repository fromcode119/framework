import { describe, expect, it, vi } from 'vitest';
import { FrontendI18nService } from '@fromcode119/react/context/frontend-i18n-service';
import { EffectiveTranslationsCache } from '@/lib/ssr/effective-translations-cache';

const resolve = (over: Partial<Parameters<typeof EffectiveTranslationsCache.resolve>[0]> = {}) =>
  EffectiveTranslationsCache.resolve({
    signature: 'gen-1',
    locale: 'bg',
    serverTranslations: {},
    frameworkTranslations: {},
    payloads: [],
    themePayloads: [],
    ...over,
  });

describe('EffectiveTranslationsCache', () => {
  const server = { footer: { text: 'Долен колонтитул' }, nav: { home: 'Начало' } };
  const framework = { bg: { account: { title: 'Профил' } } };
  const payloads = [{ bg: { cart: { title: 'Количка' } } }, { bg: { nav: { home: 'Плъгин' } } }];
  const themePayloads = [{ bg: { cart: { title: 'Кошница' } } }];
  const args = { serverTranslations: server, frameworkTranslations: framework, payloads, themePayloads };

  it('merges the layers in order, and merges them again for the next render only when an input changed', () => {
    const first = resolve(args);
    expect(first.dictionary).toMatchObject({ footer: { text: 'Долен колонтитул' }, nav: { home: 'Плъгин' }, account: { title: 'Профил' }, cart: { title: 'Кошница' } });

    const spy = vi.spyOn(FrontendI18nService, 'deepMerge');
    const second = resolve(args);
    expect(spy).not.toHaveBeenCalled();
    expect(second.dictionary).toBe(first.dictionary);

    // The same inputs in a fresh list (the registry hands out a new array per call) are still the same inputs.
    resolve({ ...args, payloads: [...payloads], themePayloads: [...themePayloads], frameworkTranslations: { ...framework } });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('is byte-identical to merging from scratch', () => {
    const cached = resolve(args).dictionary;
    const only = FrontendI18nService.localesFor('bg');
    let registered = FrontendI18nService.foldRegistration({}, framework, only);
    for (const p of payloads) registered = FrontendI18nService.foldRegistration(registered, p, only);
    let theme = {};
    for (const p of themePayloads) theme = FrontendI18nService.foldRegistration(theme, p, only);
    const fresh = FrontendI18nService.resolveEffective(server, registered, 'bg', theme);
    expect(JSON.stringify(cached)).toBe(JSON.stringify(fresh));
  });

  it('shows an edited dictionary at once: a new server payload is a new key, the old one is untouched', () => {
    const before = resolve(args).dictionary as any;
    const edited = resolve({ ...args, serverTranslations: { ...server, footer: { text: 'Редактирано' } } }).dictionary as any;
    expect(edited.footer.text).toBe('Редактирано');
    expect(before.footer.text).toBe('Долен колонтитул');
    expect(resolve(args).dictionary).toBe(before);
  });

  it('rebuilds when a plugin registers late, or for another locale or generation', () => {
    const base = resolve(args).dictionary;
    const late = resolve({ ...args, payloads: [...payloads, { bg: { extra: { key: 'ново' } } }] }).dictionary as any;
    expect(late.extra.key).toBe('ново');
    expect(late).not.toBe(base);
    expect(resolve({ ...args, locale: 'en' }).dictionary).not.toBe(base);
    expect(resolve({ ...args, signature: 'gen-2' }).dictionary).not.toBe(base);
  });
});
