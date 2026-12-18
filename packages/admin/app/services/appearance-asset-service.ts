import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Serves an external appearance's built assets (its `dist/` bundle + any css) from the mounted
 * APPEARANCE_DIR (repo-root appearance/<slug>/, bind-mounted to /app/appearance). Used by the admin
 * appearance asset route so the browser can dynamically import an appearance bundle at runtime.
 */
export class AppearanceAssetService {
  /**
   * An appearance ships its own brand (see `AppearanceCompiler`, which copies `assets/` into
   * `dist/`), so this route serves images too — not just the bundle and its stylesheet. Everything
   * unrecognised stays JavaScript, which is what the bundle and its chunks are. Getting this wrong is
   * not cosmetic: a PNG served as `application/javascript` renders today only because browsers sniff
   * `<img>` content, and stops the moment anything sets `nosniff`.
   */
  private static readonly TYPES: Readonly<Record<string, string>> = {
    '.css': 'text/css; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
  };

  private static contentType(rel: string): string {
    const dot = rel.lastIndexOf('.');
    const ext = dot < 0 ? '' : rel.slice(dot).toLowerCase();
    return AppearanceAssetService.TYPES[ext] ?? 'application/javascript; charset=utf-8';
  }

  /** One compressed copy per file version, so the same bundle is not compressed on every request. */
  private static readonly compressed = new Map<string, { etag: string; body: Uint8Array<ArrayBuffer> }>();

  private static gzipped(file: string, etag: string, body: Buffer): Uint8Array<ArrayBuffer> {
    const held = AppearanceAssetService.compressed.get(file);
    if (held?.etag === etag) return held.body;
    const packed = new Uint8Array(zlib.gzipSync(body, { level: 6 }));
    AppearanceAssetService.compressed.set(file, { etag, body: packed });
    return packed;
  }

  /** Text the browser can take compressed: the bundle, its chunks, the stylesheet, maps and svg. */
  private static compressible(type: string): boolean {
    return /javascript|css|json|svg/.test(type);
  }

  static serve(slug: string, parts: string[], request?: Request): Response {
    const baseDir = process.env.APPEARANCE_DIR || '';
    if (!baseDir) return new Response('appearance dir not configured', { status: 404 });

    const distRoot = path.resolve(baseDir, slug, 'dist');
    const full = path.resolve(distRoot, parts.join('/'));
    if (full !== distRoot && !full.startsWith(distRoot + path.sep)) {
      return new Response('forbidden', { status: 403 });
    }
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      return new Response('not found', { status: 404 });
    }
    // The files are rebuilt in place, so the browser must ask every time (`no-cache`) — but it asks
    // with the ETag of what it holds, and an unchanged file is a 304 with no body. It used to be
    // `no-store` plus a per-load query, so the whole bundle crossed the network on every page load.
    const stat = fs.statSync(full);
    const etag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
    const type = AppearanceAssetService.contentType(parts.join('/'));
    const headers: Record<string, string> = { 'content-type': type, 'cache-control': 'no-cache', etag, vary: 'accept-encoding' };
    if (request?.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    const body = fs.readFileSync(full);
    if (AppearanceAssetService.compressible(type) && /\bgzip\b/.test(request?.headers.get('accept-encoding') ?? '')) {
      return new Response(AppearanceAssetService.gzipped(full, etag, body), { headers: { ...headers, 'content-encoding': 'gzip' } });
    }
    return new Response(body, { headers });
  }
}
