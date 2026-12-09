import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';

/** Files under the app's `public/` folder, served at the root the way Next serves them. */
export class DirectStaticFiles {
  private static readonly TYPES: Record<string, string> = {
    '.js': 'application/javascript; charset=UTF-8',
    '.mjs': 'application/javascript; charset=UTF-8',
    '.css': 'text/css; charset=UTF-8',
    '.json': 'application/json; charset=UTF-8',
    '.map': 'application/json; charset=UTF-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.txt': 'text/plain; charset=UTF-8',
    '.xml': 'application/xml',
    '.webmanifest': 'application/manifest+json',
  };

  private readonly root: string;

  constructor(appDirectory: string) {
    this.root = path.resolve(appDirectory, 'public');
  }

  /** The file at `pathname`, or null when there is none (or the path tries to leave `public/`). */
  serve(pathname: string, request: Request): Response | null {
    if (request.method !== 'GET' && request.method !== 'HEAD') return null;
    const file = this.locate(pathname);
    if (!file) return null;
    const stats = statSync(file);
    const etag = `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=0',
      'Content-Type': DirectStaticFiles.TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Last-Modified': stats.mtime.toUTCString(),
      ETag: etag,
    });
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    headers.set('Content-Length', String(stats.size));
    if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { status: 200, headers });
  }

  private locate(pathname: string): string | null {
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return null;
    }
    if (decoded.includes('\0')) return null;
    const file = path.join(this.root, decoded);
    if (file !== this.root && !file.startsWith(this.root + path.sep)) return null;
    try {
      return statSync(file).isFile() ? file : null;
    } catch {
      return null;
    }
  }
}
