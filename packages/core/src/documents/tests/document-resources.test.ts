import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentResources } from '@core/documents/document-resources';
import { DocumentsIntegrationDefinition } from '@core/integrations/providers/documents-integration-definition';
import { PublicNetworkFetch } from '@core/security/public-network-fetch';

/**
 * The browser that prints sits inside the platform's network and opens a page an extension wrote. What the page
 * asks for is answered here, so these are the rules that keep it from reading the network it runs in.
 */
describe('DocumentResources', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  const ask = async (url: string, method = 'GET', hosts = ['fonts.example.com']) => {
    const send = vi.fn(async () => ({}));
    await new DocumentResources('<p>Здравей</p>', new Set(hosts), new AbortController().signal).answer({ send } as never, 's1', { requestId: 'r1', request: { url, method, headers: {} } });
    return send.mock.calls[0] as unknown as [string, any]; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  it('answers for the page itself, under a policy that allows no connection of its own', async () => {
    const [method, reply] = await ask(DocumentResources.PAGE);
    expect(method).toBe('Fetch.fulfillRequest');
    expect(Buffer.from(reply.body, 'base64').toString('utf8')).toBe('<p>Здравей</p>');
    expect(reply.responseHeaders.find((header: { name: string }) => header.name === 'content-security-policy').value).toContain("default-src 'none'");
  });

  it('refuses what the operator did not list, plain http and anything but a read — without fetching it', async () => {
    const fetched = vi.spyOn(PublicNetworkFetch, 'fetch');
    for (const [url, method] of [['https://other.example.com/a.woff2', 'GET'], ['http://fonts.example.com/a.woff2', 'GET'], ['https://fonts.example.com/a', 'POST'], ['http://redis:6379/', 'GET']]) {
      expect((await ask(url, method))[0]).toBe('Fetch.failRequest');
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it('fetches a listed host through the public-network fetch, holding every redirect to the same list', async () => {
    const fetched = vi.spyOn(PublicNetworkFetch, 'fetch').mockResolvedValue(new Response('font', { headers: { 'content-type': 'font/woff2', 'set-cookie': 'a=1' } }));
    const [method, reply] = await ask('https://fonts.example.com/a.woff2');
    expect(method).toBe('Fetch.fulfillRequest');
    expect(reply.responseHeaders).toEqual([{ name: 'content-type', value: 'font/woff2' }]);
    const allow = fetched.mock.calls[0]![2]!;
    expect([allow('fonts.example.com'), allow('elsewhere.example.com')]).toEqual([true, false]);
  });

  it('refuses a file past the size limit without reading all of it', async () => {
    let sent = 0;
    const endless = new ReadableStream({ pull: (stream) => { sent += 1; stream.enqueue(new Uint8Array(1024 * 1024)); } });
    vi.spyOn(PublicNetworkFetch, 'fetch').mockResolvedValue(new Response(endless));
    expect((await ask('https://fonts.example.com/a.woff2'))[0]).toBe('Fetch.failRequest');
    expect(sent).toBeLessThan(25);
  });

  it('is set up from the environment only when an address is stated there', () => {
    vi.stubEnv('PDF_RENDERER_URL', '');
    expect(DocumentsIntegrationDefinition.definition.resolveFromEnv!()).toBeNull();
    vi.stubEnv('PDF_RENDERER_URL', 'ws://pdf-renderer:3000/chromium');
    expect(DocumentsIntegrationDefinition.definition.resolveFromEnv!()).toMatchObject({ provider: 'chromium', config: { url: 'ws://pdf-renderer:3000/chromium' } });
  });
});
