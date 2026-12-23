import { AdminApi } from '@/lib/api';

/**
 * Fetches a file from the api and saves it. A plain link would do only for a file every page may have:
 * it carries no headers, so the api could not tell which site, or the platform, the page is asking for.
 */
export class FileDownload {
  static async save(path: string, onProgress?: Parameters<typeof AdminApi.download>[2]): Promise<string> {
    const { blob, filename } = await AdminApi.download(path, undefined, onProgress);
    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
    return filename;
  }
}
