import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextProviderDownload } from '@react/context/context-provider-download';

// The real picker logic, read from source: the built core package is not needed to test a catch around it.
vi.mock('@fromcode119/core/client', async () => ({
  BrowserFileDownload: (await import('../../core/src/clients/browser-file-download')).BrowserFileDownload,
}));

const ADMIN = { value: 'admin' } as never;

describe('a download whose save dialog is closed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ends quietly and asks the server for nothing', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('showSaveFilePicker', async () => { throw Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }); });
    await expect(ContextProviderDownload.run('/label.pdf', ADMIN, { filename: 'label.pdf' })).resolves.toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('still reports any other picker failure', async () => {
    vi.stubGlobal('showSaveFilePicker', async () => { throw Object.assign(new Error('blocked'), { name: 'SecurityError' }); });
    await expect(ContextProviderDownload.run('/label.pdf', ADMIN, { filename: 'label.pdf' })).rejects.toThrow('blocked');
  });
});
