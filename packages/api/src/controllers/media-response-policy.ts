import { Response } from 'express';

/**
 * The headers of a stored file sent from the application's own host.
 *
 * An uploaded page or drawing (`text/html`, `image/svg+xml`) could run script there with the visitor's
 * session. So only the types below are shown in place, anything else is sent as a download, and whatever
 * the browser does open is opened in a sandbox. An `<img>` still draws an SVG: a picture runs no script
 * and ignores the disposition.
 */
export class MediaResponsePolicy {
  private static readonly INLINE = /^(?:video|audio)\/|^image\/(?:jpeg|png|webp|gif|avif)$|^application\/pdf$/;

  /** `fileName` is the name offered when the file is saved; without one the address supplies it. */
  static apply(res: Response, mimeType: unknown, fileName = ''): void {
    const type = String(mimeType || 'application/octet-stream').trim().toLowerCase();
    const inline = MediaResponsePolicy.INLINE.test(type);
    res.setHeader('Content-Type', type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    if (fileName) {
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${MediaResponsePolicy.encode(fileName)}`);
    } else if (!inline) {
      res.setHeader('Content-Disposition', 'attachment');
    }
  }

  /** RFC 5987: `encodeURIComponent` leaves four characters that this header does not allow. */
  private static encode(name: string): string {
    return encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  }
}
