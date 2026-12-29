import fs from 'fs';
import path from 'path';

/**
 * Takes what a guest left in its own directory, as the app: copies of plain files, within a bound.
 *
 * The guest owns that directory and may still be running, so nothing in it is believed: every name is opened relative
 * to its parent's descriptor with `O_NOFOLLOW`, so a link, put there before or swapped in between two steps, is refused
 * rather than followed into a file only the app may read.
 */
export class GuestOutputCollector {
  private static readonly DEPTH = 8;
  private files = 0;
  private bytes = 0;

  constructor(private readonly limits: { maxBytes: number; maxFiles: number }) {}

  /** Copies the named entries of `dir` (files or directory trees) into `into`, which exists. A name that is not there is skipped. */
  collect(dir: string, names: (name: string) => boolean, into: string): void {
    const fd = GuestOutputCollector.openDirectory(dir);
    try {
      this.copyDirectory(fd, dir, into, 0, names);
    } finally {
      fs.closeSync(fd);
    }
  }

  /** The text of one file of `dir`, at most the last `maxBytes` of it; `''` when it is not a plain file there. */
  static readText(dir: string, name: string, maxBytes: number): string {
    let parent: number | null = null;
    let fd: number | null = null;
    try {
      parent = GuestOutputCollector.openDirectory(dir);
      fd = GuestOutputCollector.openFile(parent, dir, name);
      const { size } = fs.fstatSync(fd);
      const buffer = Buffer.alloc(Math.min(size, maxBytes));
      const read = fs.readSync(fd, buffer, 0, buffer.length, Math.max(0, size - buffer.length));
      return buffer.subarray(0, read).toString('utf8');
    } catch {
      return '';
    } finally {
      if (fd !== null) fs.closeSync(fd);
      if (parent !== null) fs.closeSync(parent);
    }
  }

  private copyDirectory(fd: number, shown: string, into: string, depth: number, names?: (name: string) => boolean): void {
    if (depth > GuestOutputCollector.DEPTH) throw new Error(`${shown}: directories nested too deep`);
    for (const entry of fs.readdirSync(GuestOutputCollector.through(fd, shown), { withFileTypes: true })) {
      if (names && !names(entry.name)) continue;
      this.files += 1;
      if (this.files > this.limits.maxFiles) throw new Error(`more than ${this.limits.maxFiles} files`);
      const target = path.join(into, entry.name);
      if (entry.isDirectory()) {
        const child = GuestOutputCollector.openDirectory(GuestOutputCollector.through(fd, shown, entry.name));
        try {
          fs.mkdirSync(target, { mode: 0o755 });
          this.copyDirectory(child, path.join(shown, entry.name), target, depth + 1);
        } finally {
          fs.closeSync(child);
        }
      } else {
        const source = GuestOutputCollector.openFile(fd, shown, entry.name);
        try {
          this.copyFile(source, target);
        } finally {
          fs.closeSync(source);
        }
      }
    }
  }

  /** Copied in pieces and counted as it goes: the file may grow while it is read. */
  private copyFile(source: number, target: string): void {
    const out = fs.openSync(target, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o644);
    try {
      const buffer = Buffer.allocUnsafe(64 * 1024);
      for (let read = fs.readSync(source, buffer); read > 0; read = fs.readSync(source, buffer)) {
        this.bytes += read;
        if (this.bytes > this.limits.maxBytes) throw new Error(`more than ${this.limits.maxBytes} bytes`);
        fs.writeFileSync(out, buffer.subarray(0, read));
      }
      fs.fchmodSync(out, 0o644);
    } finally {
      fs.closeSync(out);
    }
  }

  /** `O_NONBLOCK`: a named pipe in a file's place is refused below instead of waited on. */
  private static openFile(parent: number, shown: string, name: string): number {
    const fd = fs.openSync(GuestOutputCollector.through(parent, shown, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    if (fs.fstatSync(fd).isFile()) return fd;
    fs.closeSync(fd);
    throw new Error(`${path.join(shown, name)} is not a plain file`);
  }

  private static openDirectory(dir: string): number {
    return fs.openSync(dir, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
  }

  /** A path that goes through the open descriptor where the system has `/proc` (every deployment), else the plain path. */
  private static through(fd: number, shown: string, name = ''): string {
    return fs.existsSync('/proc/self/fd') ? `/proc/self/fd/${fd}/${name}` : path.join(shown, name);
  }
}
