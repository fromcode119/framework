import { DynamicPageResolver, AccountRouteGuard, HomePageResolver, DocumentRenderTiming, DocumentRoute, StorefrontDocumentRouting } from '@fromcode119/document-plan';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleUrlStrategy } from '@fromcode119/core/client';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';
import { StorefrontDocumentRequest } from '@/lib/document/storefront-document-request';

/**
 * The document speaks the language its address names. It once read only the cookie and the site's
 * default, so `?locale=bg` — the address `hreflang` advertises — answered `<html lang>` in the default.
 */
describe('StorefrontDocumentRouting locale', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  async function localeOf(path: string[], query: string, strategy: LocaleUrlStrategy): Promise<string> {
    vi.spyOn(DynamicPageResolver, 'getLocaleRoutingConfig').mockResolvedValue({ strategy, enabledLocales: new Set(['en', 'bg']) });
    vi.spyOn(AccountRouteGuard, 'enforce').mockResolvedValue(undefined as never);
    vi.spyOn(HomePageResolver, 'resolve').mockResolvedValue({ content: { id: 1 }, resolution: null, forcedLayout: '' } as never);
    const request = StorefrontDocumentRequest.from(path, new URL(`https://site.example/${path.join('/')}${query}`));
    const route: DocumentRoute = await (StorefrontDocumentRouting as any).route(request, FrontendCopy, new DocumentRenderTiming());
    return route.document.locale;
  }

  it('takes the language from the query', async () => {
    expect(await localeOf([], '?locale=bg', LocaleUrlStrategy.QUERY)).toBe('bg');
  });

  it('takes the language from the path', async () => {
    expect(await localeOf(['bg'], '', LocaleUrlStrategy.PATH)).toBe('bg');
  });
});
