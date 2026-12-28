import { describe, expect, it } from 'vitest';
import { FrameworkLocalePacks } from '@fromcode119/react/i18n/framework-locale-packs';
import { FrameworkTranslations } from '@fromcode119/react/i18n/framework-translations';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';
import { FrontendCopyLocales } from '@/lib/i18n/frontend-copy-locales';
import { DocumentLocaleCopy } from '@/runtime/document-locale-copy';
import { FrontendRuntimeConfig } from '@/runtime/frontend-runtime-config';

/**
 * The storefront runtime bundle ships the framework's copy in English only; a document carries its own
 * language and the runtime registers it before hydrating. These pin what the document carries and that
 * the runtime adopts it.
 */
describe('framework copy in the document language', () => {
  it('carries one language, every feature merged, and nothing for English', () => {
    const de = FrameworkLocalePacks.forLocale('de-AT');
    expect(Object.keys(de).sort()).toEqual(['account', 'auth', 'controls', 'files', 'storefrontNotice', 'view']);
    expect(FrameworkLocalePacks.forLocale('en')).toEqual({});
    expect(Object.keys(FrontendCopyLocales.forLocale('fr'))).toEqual(['frontend']);
    expect(FrontendCopyLocales.forLocale('en')).toEqual({});
  });

  it('is what the runtime registers from the document', () => {
    const config = FrontendRuntimeConfig.fromJson({
      locale: 'it',
      frameworkCopy: { probe: { word: 'Caricamento' } },
      frontendCopy: { frontend: { probe: 'Ciao' } },
    });
    DocumentLocaleCopy.adopt(config);
    expect(FrameworkTranslations.in('it', 'probe.word')).toBe('Caricamento');
    expect(FrontendCopy.t('it', 'frontend.probe')).toBe('Ciao');
  });
});
