import { afterEach, describe, expect, it, vi } from 'vitest';
// Configures the storefront host (transport, request reader) the server api calls read.
import '@/lib/server-api/server-api';
import { ServerApi } from '@fromcode119/document-plan';
import { ThemeDataPrefetcher } from '@/lib/theme/theme-data-prefetcher';

describe('ThemeDataPrefetcher.fetchEntry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const answering = (...statuses: number[]) => {
    vi.spyOn(ServerApi, 'buildForwardedAuthHeaders').mockResolvedValue({});
    const fetch = vi.fn();
    for (const status of statuses) fetch.mockResolvedValueOnce(new Response(status === 200 ? '{"ok":1}' : '', { status }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('takes a 4xx as the answer and does not wait to ask again', async () => {
    const fetch = answering(404);
    const started = Date.now();
    expect(await ThemeDataPrefetcher.fetchEntry('http://api/x')).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(100);
  });

  it('asks once more when the API did not answer', async () => {
    const fetch = answering(503, 200);
    expect(await ThemeDataPrefetcher.fetchEntry('http://api/x')).toEqual({ ok: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
