import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentRenderTiming, DocumentRoute, IDocumentCopy, SiteVisibilityVerdict, StorefrontDocumentRouting } from '../src';

/**
 * The page's route starts beside the site's visibility check, not after it, but the verdict still
 * decides: a closed site gets the holding route, and nothing the route returned or threw reaches it.
 */
describe('StorefrontDocumentRouting visibility', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const request = { segments: [], pathname: '/', searchParams: {}, search: '', origin: '' };
  const copy: IDocumentCopy = { t: () => '' };
  const route = (impl: () => Promise<DocumentRoute>) => vi.spyOn(StorefrontDocumentRouting as never, 'route' as never).mockImplementation(impl as never);

  it('starts the route before the verdict arrives', async () => {
    let decide!: (value: boolean) => void;
    vi.spyOn(SiteVisibilityVerdict, 'isReadable').mockReturnValue(new Promise((resolve) => { decide = resolve; }));
    const page = DocumentRoute.holding();
    const spy = route(async () => page);
    const answer = StorefrontDocumentRouting.decide(request, copy, new DocumentRenderTiming());
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
    decide(true);
    expect(await answer).toBe(page);
  });

  it('answers a closed site with the holding route, ignoring the route and anything it throws', async () => {
    vi.spyOn(SiteVisibilityVerdict, 'isReadable').mockResolvedValue(false);
    route(async () => { throw new Error('NEXT_REDIRECT'); });
    expect((await StorefrontDocumentRouting.decide(request, copy, new DocumentRenderTiming())).isHolding).toBe(true);
  });

  it('passes a redirect the route throws on an open site through unchanged', async () => {
    vi.spyOn(SiteVisibilityVerdict, 'isReadable').mockResolvedValue(true);
    const redirect = new Error('NEXT_REDIRECT');
    route(async () => { throw redirect; });
    await expect(StorefrontDocumentRouting.decide(request, copy, new DocumentRenderTiming())).rejects.toBe(redirect);
  });
});
