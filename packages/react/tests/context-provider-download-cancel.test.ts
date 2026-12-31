import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextProviderDownload } from '@react/context/context-provider-download';

const ADMIN = vi.hoisted(() => ({ value: 'admin' }) as never);

// The real picker logic, read from source: the built core package is not needed to test a catch around it.
class PageSite {
  static headers: Record<string, string> = {};
}

vi.mock('@fromcode119/core/client', async () => ({
  ClientType: { ADMIN_UI: ADMIN },
  ConsoleScopeHeaders: { current: () => ({}) },
  AdminSiteBinding: { downloadHeaders: () => PageSite.headers },
  BrowserFileDownload: (await import('../../core/src/clients/browser-file-download')).BrowserFileDownload,
}));

describe('a download whose save dialog is closed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ends quietly and asks the server for nothing', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('showSaveFilePicker', async () => { throw Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }); });
    await expect(ContextProviderDownload.run('/label.pdf', ADMIN, { filename: 'label.pdf' })).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('still reports any other picker failure', async () => {
    vi.stubGlobal('showSaveFilePicker', async () => { throw Object.assign(new Error('blocked'), { name: 'SecurityError' }); });
    await expect(ContextProviderDownload.run('/label.pdf', ADMIN, { filename: 'label.pdf' })).rejects.toThrow('blocked');
  });

  it('names the site the page was opened for, and only in the console', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init: { headers: Record<string, string> }) => new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', fetchSpy);
    PageSite.headers = { 'X-Framework-Site': 'example-site' };
    await expect(ContextProviderDownload.run('/label.pdf', ADMIN)).rejects.toThrow();
    await expect(ContextProviderDownload.run('/label.pdf', { value: 'frontend' } as never)).rejects.toThrow();
    expect(fetchSpy.mock.calls.map(([, init]) => init.headers['X-Framework-Site'])).toEqual(['example-site', undefined]);
  });
});
