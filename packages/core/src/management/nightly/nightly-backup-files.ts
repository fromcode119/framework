import fs from 'fs';
import path from 'path';
import { NightlyBackupFolders } from '@core/management/nightly/nightly-backup-folders';
import { INightlyBackupFilePlan } from '@core/management/nightly/interfaces/nightly-backup-file-plan.interface';

/**
 * Copies a folder into a nightly copy so that only what changed takes new space.
 *
 * A file whose size and modification time match the same file in the previous copy is a HARD LINK to
 * it: both copies show the whole file, the disk holds it once, and deleting one copy frees nothing the
 * other still uses. Everything else is copied, keeping its mode and modification time, so tomorrow's
 * run can recognise it. A file in a copy is never written to again — that would change every copy that
 * links it.
 *
 * The walk is planned before anything is written, so the run knows how many bytes it is about to add
 * and can refuse before it fills the disk.
 */
export class NightlyBackupFiles {
  /** What copying `dir` as `files/<key>` would do; `previousFiles` is the last copy's `files` folder. */
  static async plan(dir: string, key: string, previousFiles: string | null, unreadable: string[]): Promise<INightlyBackupFilePlan[]> {
    const plan: INightlyBackupFilePlan[] = [];
    if (fs.existsSync(dir)) await NightlyBackupFiles.walk(dir, key, previousFiles, plan, unreadable, await fs.promises.realpath(dir));
    return plan;
  }

  /** Bytes the plan copies anew (not linked). */
  static addedBytes(plan: INightlyBackupFilePlan[]): number {
    return plan.reduce((total, file) => total + (file.linkFrom || file.symlink !== null || file.directory ? 0 : file.size), 0);
  }

  /** Writes the plan under `targetFiles`. A file that vanished since the plan was made is left out. */
  static async write(plan: INightlyBackupFilePlan[], targetFiles: string): Promise<void> {
    for (const file of plan) {
      const target = path.join(targetFiles, file.relative);
      if (file.directory) {
        await fs.promises.mkdir(target, { recursive: true });
        continue;
      }
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      try {
        if (file.symlink !== null) {
          await fs.promises.symlink(file.symlink, target);
        } else if (file.linkFrom && await NightlyBackupFiles.tryLink(file.linkFrom, target)) {
          continue;
        } else {
          await NightlyBackupFiles.copyRegular(file.source, target, file.mtimeMs, { dev: file.dev, ino: file.ino, root: file.root });
        }
      } catch (error: any) {
        // Gone since the plan, or turned into a link: left out, as the copy only takes what was planned.
        if (error?.code !== 'ENOENT' && error?.code !== 'ELOOP') throw error;
      }
    }
  }

  /**
   * Copies one regular file without following a link: the folders are written by plugins and sites, so
   * an entry planned as a file may be a link to a server secret by the time it is copied — or a folder on
   * its path may be. The source is opened with `O_NOFOLLOW` (and `O_NONBLOCK`, so a FIFO put in its place
   * cannot hang the run), and copied only when the handle is still the planned file (`expected` dev/inode);
   * anything else is left out. The target is created exclusively, never through a link that appeared in
   * its place. Mode bits beyond permissions — setuid, setgid, sticky — are dropped.
   */
  static async copyRegular(source: string, target: string, mtimeMs: number, expected: { dev: number; ino: number; root: string } | null = null): Promise<void> {
    if (expected && !await NightlyBackupFiles.inside(source, expected.root)) return;
    const input = await fs.promises.open(source, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const stat = await input.stat();
      if (!stat.isFile()) return;
      if (expected && (stat.dev !== expected.dev || stat.ino !== expected.ino)) return;
      // Where the OPEN handle really is (Linux): a check of the path could be raced, this one cannot.
      const opened = await fs.promises.readlink(`/proc/self/fd/${input.fd}`).catch(() => null);
      if (expected && opened !== null && !NightlyBackupFiles.within(opened, expected.root)) return;
      const output = await fs.promises.open(target, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, stat.mode & 0o777);
      try {
        const buffer = Buffer.allocUnsafe(1024 * 1024);
        for (let read = 1; read > 0;) {
          ({ bytesRead: read } = await input.read(buffer, 0, buffer.length, null));
          if (read > 0) await output.write(buffer, 0, read);
        }
        await output.chmod(stat.mode & 0o777);
        await output.utimes(mtimeMs / 1000, mtimeMs / 1000);
      } finally {
        await output.close();
      }
    } finally {
      await input.close();
    }
  }

  /** Puts `sourceDir` (a copy's `files/<key>`) back over `targetDir`, removing what the copy does not hold. */
  static async restore(sourceDir: string, targetDir: string): Promise<void> {
    await fs.promises.mkdir(targetDir, { recursive: true });
    const keep = new Set<string>();
    for (const entry of fs.existsSync(sourceDir) ? await fs.promises.readdir(sourceDir, { withFileTypes: true }) : []) {
      keep.add(entry.name);
      const source = path.join(sourceDir, entry.name);
      const target = path.join(targetDir, entry.name);
      if (entry.isDirectory()) {
        const existing = await fs.promises.lstat(target).catch(() => null);
        if (existing && !existing.isDirectory()) await fs.promises.rm(target, { recursive: true, force: true });
        // A folder the platform may not read was not copied either (the copy names it): left as it is.
        else if (existing && !await NightlyBackupFiles.readable(target, existing)) continue;
        await NightlyBackupFiles.restore(source, target);
      } else {
        await fs.promises.rm(target, { recursive: true, force: true });
        if (entry.isSymbolicLink()) await fs.promises.symlink(await fs.promises.readlink(source), target);
        else await NightlyBackupFiles.copyRegular(source, target, (await fs.promises.lstat(source)).mtimeMs);
      }
    }
    for (const name of await fs.promises.readdir(targetDir)) {
      if (keep.has(name) || NightlyBackupFolders.isSkipped(name)) continue;
      // What the platform may not read was never copied (the copy names it), so it is not removed either:
      // a plugin's own private folder stays as it is.
      const target = path.join(targetDir, name);
      const stat = await fs.promises.lstat(target).catch(() => null);
      if (!stat || !await NightlyBackupFiles.readable(target, stat)) continue;
      await fs.promises.rm(target, { recursive: true, force: true });
    }
  }

  /** Whether the platform may read `target` (a link counts as readable: it is the link that is copied). */
  private static async readable(target: string, stat: fs.Stats): Promise<boolean> {
    if (stat.isSymbolicLink()) return true;
    const access = stat.isDirectory() ? fs.constants.R_OK | fs.constants.X_OK : fs.constants.R_OK;
    return fs.promises.access(target, access).then(() => true, () => false);
  }

  private static async tryLink(from: string, to: string): Promise<boolean> {
    try {
      await fs.promises.link(from, to);
      return true;
    } catch {
      return false;
    }
  }

  /** True while `file`'s real path is inside `root`: no folder on its path has become a link out of it. */
  private static async inside(file: string, root: string): Promise<boolean> {
    return NightlyBackupFiles.within(await fs.promises.realpath(path.dirname(file)).catch(() => ''), root);
  }

  private static within(real: string, root: string): boolean {
    return real === root || real.startsWith(`${root}${path.sep}`);
  }

  private static async walk(dir: string, relative: string, previousFiles: string | null, plan: INightlyBackupFilePlan[], unreadable: string[], root: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (error: any) {
      unreadable.push(relative);
      // Not even as an empty folder: the copy says it could not read it, and a restore leaves it alone.
      if (plan.length && plan[plan.length - 1].relative === relative && plan[plan.length - 1].directory) plan.pop();
      return;
    }
    for (const entry of entries) {
      if (NightlyBackupFolders.isSkipped(entry.name)) continue;
      const source = path.join(dir, entry.name);
      const child = path.join(relative, entry.name);
      if (entry.isDirectory()) {
        const folder = await fs.promises.lstat(source).catch(() => null);
        if (!folder || !folder.isDirectory()) continue;
        plan.push({ relative: child, source, size: 0, mtimeMs: folder.mtimeMs, mode: folder.mode, dev: folder.dev, ino: folder.ino, root, linkFrom: null, symlink: null, directory: true });
        await NightlyBackupFiles.walk(source, child, previousFiles, plan, unreadable, root);
        continue;
      }
      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      const stat = await fs.promises.lstat(source).catch(() => null);
      if (!stat || !await NightlyBackupFiles.inside(source, root)) continue;
      if (entry.isSymbolicLink()) {
        plan.push({ relative: child, source, size: 0, mtimeMs: stat.mtimeMs, mode: stat.mode, dev: stat.dev, ino: stat.ino, root, linkFrom: null, symlink: await fs.promises.readlink(source), directory: false });
        continue;
      }
      const readable = await fs.promises.access(source, fs.constants.R_OK).then(() => true, () => false);
      if (!readable) {
        unreadable.push(child);
        continue;
      }
      plan.push({ relative: child, source, size: stat.size, mtimeMs: stat.mtimeMs, mode: stat.mode, dev: stat.dev, ino: stat.ino, root, linkFrom: await NightlyBackupFiles.unchanged(previousFiles, child, stat), symlink: null, directory: false });
    }
  }

  /** The previous copy of `child`, when it has the same size and modification time; otherwise `null`. */
  private static async unchanged(previousFiles: string | null, child: string, stat: fs.Stats): Promise<string | null> {
    if (!previousFiles) return null;
    const previous = path.join(previousFiles, child);
    const before = await fs.promises.lstat(previous).catch(() => null);
    return before && before.isFile() && before.size === stat.size && Math.trunc(before.mtimeMs) === Math.trunc(stat.mtimeMs) ? previous : null;
  }
}
