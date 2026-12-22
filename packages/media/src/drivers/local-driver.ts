import fs from 'fs/promises';
import { createReadStream } from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { randomUUID } from 'crypto';
import { IStorageDriver } from '@media/index';
import { MediaStorageConstants } from '@media/constants/media-storage.constants';
import { IStorageByteRange } from '@media/interfaces/storage-byte-range.interface';

export class LocalStorageDriver implements IStorageDriver {
  public readonly provider = 'local';

  /**
   * The directory may be a FUNCTION, resolved on every access rather than captured once.
   *
   * A deployment that serves several sites gives each one its own subdirectory, and which one is
   * current depends on the request being served — so a driver built at boot, where there is no
   * request, captured the shared parent and every site read and wrote into it. This package knows
   * nothing about sites and should not: it knows only that its root is answered when asked.
   *
   * `sharedDir` is where files written before the directory was split still sit. Reads look there when
   * the directory in force has no such file; nothing is written to it, and only `deleteShared` removes from
   * it, for a caller that has proved the file is its own.
   */
  constructor(
    private readonly uploadDirInput: string | (() => string),
    private publicUrlBase: string,
    private readonly sharedDir?: string,
  ) {}

  /** The directory in force right now. */
  private get uploadDir(): string {
    return typeof this.uploadDirInput === 'function' ? this.uploadDirInput() : this.uploadDirInput;
  }

  /**
   * The public path segment files are served under, with no surrounding slashes.
   *
   * Both fallbacks come from ONE constant now. They used to be separate literals that disagreed —
   * `/uploads` when no base was configured, `uploads` when the configured base failed to parse — so the
   * result depended on which way it went wrong.
   */
  private resolvePublicBasePath(): string {
    const rawBase = String(this.publicUrlBase || '').trim();
    if (!rawBase) return MediaStorageConstants.DEFAULT_PUBLIC_SEGMENT;

    if (/^https?:\/\//i.test(rawBase)) {
      try {
        const pathname = new URL(rawBase).pathname || '';
        return pathname.replace(/^\/+|\/+$/g, '');
      } catch {
        return MediaStorageConstants.DEFAULT_PUBLIC_SEGMENT;
      }
    }

    return rawBase.replace(/^\/+|\/+$/g, '');
  }

  private normalizePublicFilePath(filepath: string): string {
    const rawPath = String(filepath || '').trim();
    if (!rawPath) return '';

    let normalized = rawPath;
    try {
      normalized = decodeURIComponent(normalized);
    } catch {
      // Keep original path if decode fails.
    }

    normalized = normalized.replace(/\\/g, '/').replace(/^\/+/, '');
    const publicBasePath = this.resolvePublicBasePath();

    if (publicBasePath && normalized.startsWith(`${publicBasePath}/`)) {
      normalized = normalized.slice(publicBasePath.length + 1);
    } else if (publicBasePath && normalized === publicBasePath) {
      normalized = '';
    }

    return normalized;
  }

  async save(file: Buffer, filename: string, options?: any): Promise<string> {
    const ext = path.extname(filename);
    const rawBasename = path.basename(filename, ext);
    // Sanitize filename to avoid issues with spaces or special characters on disk
    const slugifiedBasename = rawBasename
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
        
    const id = randomUUID();
    const newFilename = `${slugifiedBasename || 'file'}-${id}${ext.toLowerCase()}`;
    const fullPath = path.join(this.uploadDir, newFilename);

    await fs.mkdir(this.uploadDir, { recursive: true });
    
    await fs.writeFile(fullPath, file);

    return newFilename;
  }

  async read(filepath: string): Promise<Buffer> {
    return fs.readFile(await this.locate(filepath));
  }

  /**
   * Resolves inside `uploadDir` or throws. `normalizePublicFilePath` strips leading slashes but does
   * nothing about `..`, so without this a stored path is the only thing standing between a caller and
   * the rest of the filesystem. Every path-taking method goes through it: `read` and `delete` used to
   * `path.join` directly, and a plugin's `context.storage.remove('../../…')` unlinked files anywhere the
   * api process could write.
   */
  private resolveContainedPath(filepath: string): string {
    const root = path.resolve(this.uploadDir);
    const fullPath = path.resolve(root, this.normalizePublicFilePath(filepath));
    const isContained = fullPath === root || fullPath.startsWith(`${root}${path.sep}`);
    if (!isContained) throw new Error('Resolved path escapes the storage directory');
    return fullPath;
  }

  /**
   * The file to read: the one in the directory in force, else the one in the shared parent. Only a bare
   * file name is looked up there. Those files sit flat, and a path with a folder in it could name
   * another directory's file.
   */
  private async locate(filepath: string): Promise<string> {
    const own = this.resolveContainedPath(filepath);
    const name = this.normalizePublicFilePath(filepath);
    if (!this.sharedDir || !name || name.includes('/') || name === '..') return own;
    const exists = await fs.access(own).then(() => true, () => false);
    return exists ? own : path.join(path.resolve(this.sharedDir), name);
  }

  async stream(filepath: string, range?: IStorageByteRange): Promise<Readable> {
    const fullPath = await this.locate(filepath);
    // stat first: createReadStream reports a missing file asynchronously on the stream, by which point
    // the caller has usually already committed response headers.
    await fs.access(fullPath);
    return range ? createReadStream(fullPath, { start: range.start, end: range.end }) : createReadStream(fullPath);
  }

  async delete(filepath: string): Promise<void> {
    await fs.unlink(this.resolveContainedPath(filepath));
  }

  /** Removes a bare file name from the shared parent. The caller decides whose the file is. */
  async deleteShared(filepath: string): Promise<void> {
    const name = this.normalizePublicFilePath(filepath);
    if (!this.sharedDir || !name || name.includes('/') || name === '..') return;
    await fs.unlink(path.join(path.resolve(this.sharedDir), name)).catch((error: any) => {
      if (error?.code !== 'ENOENT') throw error;
    });
  }

  getUrl(filepath: string): string {
    const base = String(this.publicUrlBase || '').trim().replace(/\/+$/, '');
    const normalizedPath = this.normalizePublicFilePath(filepath);

    if (!normalizedPath) return base;

    const encodedPath = normalizedPath
      .split('/')
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join('/');

    return `${base}/${encodedPath}`;
  }
}
