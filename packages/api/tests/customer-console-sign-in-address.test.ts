import { SiteBaseUrl } from '@fromcode119/core';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';

/**
 * A customers' console signs nobody in itself: its people are the selling site's customers, so its sign-in
 * is the site's, which then opens the console for them.
 */
describe('WorkspaceHostService.signInOf', () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends to the selling site's sign-in, coming back through the console hand-off", async () => {
    vi.spyOn(SiteBaseUrl, 'forSite').mockResolvedValue('https://shop.example.test');
    const address = new URL(await WorkspaceHostService.signInOf('shop'));
    expect(`${address.origin}${address.pathname}`).toBe('https://shop.example.test/login');
    expect(address.searchParams.get('next')).toMatch(/\/auth\/workspace-console\/open$/);
  });

  it('keeps the console form when the site has no address to send to', async () => {
    vi.spyOn(SiteBaseUrl, 'forSite').mockResolvedValue('');
    expect(await WorkspaceHostService.signInOf('shop')).toBe('');
  });
});
