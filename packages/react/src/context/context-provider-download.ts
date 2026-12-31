import { AdminSiteBinding, BrowserFileDownload, ClientType, ConsoleScopeHeaders } from '@fromcode119/core/client';
import { IApiDownloadOptions } from '@fromcode119/core/client';

/**
 * A file the api hands out, saved by the browser — sent as this surface's own requests are (its
 * client header, its session cookie, and in the console the site the page was opened for). A plain link carries neither header, so on a private site the
 * console asking for its own file read as a stranger and was refused. Answers false when the person closed
 * the save dialog, so a caller never says a file was saved that was not.
 */
export class ContextProviderDownload {
  static async run(url: string, clientType: ClientType, options: IApiDownloadOptions = {}): Promise<boolean> {
    let target: Awaited<ReturnType<typeof BrowserFileDownload.target>>;
    try {
      target = await BrowserFileDownload.target(options.filename || 'download');
    } catch (error) {
      // Closing the save dialog is the user declining the download, not a failure: no request, no error.
      if ((error as { name?: string } | null)?.name === 'AbortError') return false;
      throw error;
    }
    const response = await fetch(url, { credentials: 'include', headers: { 'X-Framework-Client': clientType.value, ...(clientType === ClientType.ADMIN_UI ? { ...ConsoleScopeHeaders.current(), ...AdminSiteBinding.downloadHeaders() } : {}) } });
    if (!response.ok) {
      await target?.writable.abort().catch(() => undefined);
      const payload = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
      throw Object.assign(new Error(payload?.error || `The download failed (${response.status}).`), { statusCode: response.status, data: payload });
    }
    await BrowserFileDownload.save(response, target, options);
    return true;
  }
}
