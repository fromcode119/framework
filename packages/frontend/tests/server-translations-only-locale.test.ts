import { describe, expect, it, vi } from 'vitest';
import { FrontendI18nService } from '@fromcode119/react/context/frontend-i18n-service';

/** A per-locale dictionary that counts how many times something reads it, the way a lazy bundle's would. */
function counted(dict: Record<string, unknown>): { value: Record<string, unknown>; reads: () => number } {
  let reads = 0;
  const value = new Proxy({} as Record<string, unknown>, {
    ownKeys: () => (reads++, Reflect.ownKeys(dict)),
    getOwnPropertyDescriptor: (_, key) => ({ ...Reflect.getOwnPropertyDescriptor(dict, key)!, configurable: true }),
    get: (_, key) => Reflect.get(dict, key),
    has: (_, key) => Reflect.has(dict, key),
  });
  return { value, reads: () => reads };
}

const bundle = {
  en: { shop: { cart: 'Cart', pay: 'Pay' } },
  bg: { shop: { cart: 'Количка' } },
  de: { shop: { cart: 'Warenkorb' } },
  'pt-BR': { shop: { cart: 'Carrinho' } },
  pt: { shop: { cart: 'Cesto', pay: 'Pagar' } },
};

function effective(locale: string, only?: ReadonlySet<string>): Record<string, unknown> {
  let registered = FrontendI18nService.foldRegistration({}, bundle, only);
  registered = FrontendI18nService.foldRegistration(registered, bundle.en, only);
  return FrontendI18nService.resolveEffective({ server: 'x' }, registered, locale, {});
}

describe('a server render folds only its own language', () => {
  it.each(['en', 'bg', 'de', 'pt-BR', 'pt', 'fr', 'bg-BG', 'PT_br'])('%s resolves the same as with every language folded', (locale) => {
    expect(effective(locale, FrontendI18nService.localesFor(locale))).toEqual(effective(locale));
  });

  it('never reads the dictionaries of the other languages', () => {
    const en = counted(bundle.en);
    const bg = counted(bundle.bg);
    const de = counted(bundle.de);
    FrontendI18nService.foldRegistration({}, { en: en.value, bg: bg.value, de: de.value }, FrontendI18nService.localesFor('bg'));
    expect(bg.reads()).toBeGreaterThan(0);
    expect(de.reads()).toBe(0);
    expect(en.reads()).toBe(0);
  });

  it('keeps the wildcard registration of a flat dictionary', () => {
    const folded = FrontendI18nService.foldRegistration({}, { shop: { cart: 'Cart' } }, FrontendI18nService.localesFor('bg'));
    expect(folded[FrontendI18nService.WILDCARD]).toEqual({ shop: { cart: 'Cart' } });
  });

  it('without a filter behaves as before', () => {
    expect(Object.keys(FrontendI18nService.foldRegistration({}, bundle)).sort()).toEqual(['bg', 'de', 'en', 'pt', 'pt-br'].sort().map((k) => k));
    void vi;
  });
});
