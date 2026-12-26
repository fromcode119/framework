import fs from 'fs';

/**
 * Bytes of a large file, read a page at a time and never held whole: the pages used last are kept, the rest
 * stay on disk, where the operating system caches them for every process at once.
 */
export class PagedFile {
  static readonly PAGE_BYTES = 4096;
  /** 2 MB at most. */
  static readonly PAGES = 512;

  readonly size: number;
  private readonly descriptor: number;
  private readonly pages = new Map<number, Buffer>();

  constructor(file: string) {
    this.descriptor = fs.openSync(file, 'r');
    this.size = fs.fstatSync(this.descriptor).size;
  }

  /** `length` bytes from `offset`; a range the file does not hold is an error, never a short answer. */
  bytes(offset: number, length: number): Buffer {
    if (offset < 0 || length < 0 || offset + length > this.size) throw new RangeError(`Bytes ${offset}+${length} are outside a file of ${this.size}`);
    const first = Math.floor(offset / PagedFile.PAGE_BYTES);
    const start = offset - first * PagedFile.PAGE_BYTES;
    if (start + length <= PagedFile.PAGE_BYTES) return this.page(first).subarray(start, start + length);
    const whole = Buffer.allocUnsafe(length);
    for (let done = 0; done < length;) {
      const at = offset + done;
      const page = Math.floor(at / PagedFile.PAGE_BYTES);
      done += this.page(page).copy(whole, done, at - page * PagedFile.PAGE_BYTES);
    }
    return whole;
  }

  close(): void {
    this.pages.clear();
    fs.closeSync(this.descriptor);
  }

  private page(index: number): Buffer {
    const kept = this.pages.get(index);
    if (kept) {
      this.pages.delete(index);
      this.pages.set(index, kept);
      return kept;
    }
    const at = index * PagedFile.PAGE_BYTES;
    // Its own memory, not a slice of Node's shared pool: a kept slice would keep the whole pool block.
    const page = Buffer.alloc(Math.min(PagedFile.PAGE_BYTES, this.size - at));
    for (let read = 0; read < page.length;) {
      const count = fs.readSync(this.descriptor, page, read, page.length - read, at + read);
      if (count === 0) throw new RangeError(`The file ended at ${at + read}, before the ${this.size} bytes it had when opened`);
      read += count;
    }
    if (this.pages.size >= PagedFile.PAGES) this.pages.delete(this.pages.keys().next().value as number);
    this.pages.set(index, page);
    return page;
  }
}
