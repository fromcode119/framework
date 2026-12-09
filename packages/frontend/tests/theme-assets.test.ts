import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServerApiPaths, ServerFetchOutcome, ServerApi } from '@fromcode119/document-plan';
// Configures the storefront host (transport, request reader) the server api calls read.
import '@/lib/server-api/server-api';
import { renderToStaticMarkup } from 'react-dom/server';

// The component file exports only the class; render its static.
import { ThemeAssetsView } from '@/components/theme-assets';

const preloadSpy = vi.hoisted(() => vi.fn());

vi.mock('react-dom', async () => {
  const actual = await vi.importActual<typeof import('react-dom')>('react-dom');
  return {
    ...actual,
    preload: preloadSpy,
  };
});

describe('ThemeAssets', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    preloadSpy.mockReset();
  });

  it('uses the absolute theme entry origin for relative headLinks when api env is unavailable', async () => {
    vi.spyOn(ServerApi, 'serverFetchInternalResponseOutcome').mockResolvedValue(ServerFetchOutcome.resolved<Response>(null));
    vi.spyOn(ServerApi, 'serverFetchJsonOutcome').mockResolvedValue(ServerFetchOutcome.resolved({
      activeTheme: {
        slug: 'example-theme',
        ui: {
          entry: 'http://api.framework.local/api/themes/example-theme/ui/bundle.js?v=1.0.10',
          headLinks: [
            {
              rel: 'preload',
              href: '/api/themes/example-theme/ui/logo.webp',
              as: 'image',
              type: 'image/webp',
            },
          ],
        },
      },
    }));
    vi.spyOn(ServerApiPaths, 'buildPublicApiBaseUrl').mockReturnValue('');

    renderToStaticMarkup(await ThemeAssetsView.render());

    expect(preloadSpy).toHaveBeenCalledWith(
      'http://api.framework.local/api/themes/example-theme/ui/logo.webp',
      expect.objectContaining({
        as: 'image',
        type: 'image/webp',
      }),
    );
  });
});
