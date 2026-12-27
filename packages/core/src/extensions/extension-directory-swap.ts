import * as fs from 'fs';
import * as path from 'path';
import { randomBytes } from 'crypto';

/**
 * Replaces an installed plugin, theme or appearance directory as a whole.
 *
 * An update used to delete the directory and copy the new files in one by one. For as long as that took,
 * anything reading the directory saw it empty or half-written — and during a rolling deploy a second api
 * boots beside the first: one booted mid-copy, read the old manifest with the new files, failed the
 * integrity check and kept the plugin in error until the next restart, which took a shop down.
 *
 * Now the new content is built in a hidden sibling (scanners skip names starting with "."), then swapped
 * in by rename on the same filesystem. A reader sees the complete old directory or the complete new one.
 */
export class ExtensionDirectorySwap {
  /** Far longer than any install takes, so a swap another process is still filling is never touched. */
  private static readonly ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;

  static async replace(targetDir: string, fill: (stagingDir: string) => Promise<void>): Promise<void> {
    const swap = ExtensionDirectorySwap.stage(targetDir);
    try {
      await fill(swap.staging);
    } catch (error) {
      ExtensionDirectorySwap.discard(swap.staging);
      throw error;
    }
    ExtensionDirectorySwap.commit(targetDir, swap);
  }

  /** The same, for an installer that fills the directory synchronously. */
  static replaceSync(targetDir: string, fill: (stagingDir: string) => void): void {
    const swap = ExtensionDirectorySwap.stage(targetDir);
    try {
      fill(swap.staging);
    } catch (error) {
      ExtensionDirectorySwap.discard(swap.staging);
      throw error;
    }
    ExtensionDirectorySwap.commit(targetDir, swap);
  }

  /** Removes a staging directory; a failure to clean up never replaces the error that made it necessary. */
  private static discard(stagingDir: string): void {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Left behind under a hidden name, which every scanner skips; the next swap uses a new name.
    }
  }

  private static stage(targetDir: string): { staging: string; previous: string } {
    const parent = path.dirname(targetDir);
    const name = path.basename(targetDir);
    ExtensionDirectorySwap.discardAbandoned(parent, name);
    const tag = randomBytes(4).toString('hex');
    const staging = path.join(parent, `.${name}.incoming-${tag}`);
    fs.mkdirSync(staging, { recursive: true });
    return { staging, previous: path.join(parent, `.${name}.previous-${tag}`) };
  }

  /**
   * Removes the staging directories of this extension that a killed process left behind. Only `incoming`
   * ones: a `previous` directory can be the only copy of an extension whose swap was cut short.
   */
  private static discardAbandoned(parent: string, name: string): void {
    const prefix = `.${name}.incoming-`;
    const before = Date.now() - ExtensionDirectorySwap.ABANDONED_AFTER_MS;
    for (const entry of fs.existsSync(parent) ? fs.readdirSync(parent) : []) {
      if (!entry.startsWith(prefix)) continue;
      const abandoned = path.join(parent, entry);
      const stat = fs.statSync(abandoned, { throwIfNoEntry: false });
      if (stat && stat.mtimeMs < before) ExtensionDirectorySwap.discard(abandoned);
    }
  }

  private static commit(targetDir: string, swap: { staging: string; previous: string }): void {
    try {
      ExtensionDirectorySwap.rename(targetDir, swap);
    } catch (error) {
      if (!ExtensionDirectorySwap.isMountPoint(error)) {
        ExtensionDirectorySwap.discard(swap.staging);
        throw error;
      }
      // The directory is a mount point (a bind-mounted extension): it cannot be renamed, so its
      // contents are replaced instead. Not atomic, but the only way to replace it at all.
      ExtensionDirectorySwap.replaceContents(targetDir, swap.staging);
    }
  }

  private static rename(targetDir: string, swap: { staging: string; previous: string }): void {
    const hadPrevious = fs.existsSync(targetDir);
    if (hadPrevious) fs.renameSync(targetDir, swap.previous);
    try {
      fs.renameSync(swap.staging, targetDir);
    } catch (error) {
      if (hadPrevious) fs.renameSync(swap.previous, targetDir);
      throw error;
    }
    if (hadPrevious) fs.rmSync(swap.previous, { recursive: true, force: true });
  }

  private static isMountPoint(error: unknown): boolean {
    const code = (error as NodeJS.ErrnoException)?.code;
    return code === 'EBUSY' || code === 'EXDEV';
  }

  private static replaceContents(targetDir: string, stagingDir: string): void {
    try {
      for (const entry of fs.readdirSync(targetDir)) fs.rmSync(path.join(targetDir, entry), { recursive: true, force: true });
      ExtensionDirectorySwap.copyTree(stagingDir, targetDir);
    } finally {
      ExtensionDirectorySwap.discard(stagingDir);
    }
  }

  /**
   * Copies a directory tree file by file. `fs.cpSync` is refused with EACCES on some bind-mounted file
   * systems (Docker Desktop's virtiofs) where creating each directory and copying each file works.
   */
  static copyTree(from: string, to: string): void {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      const source = path.join(from, entry.name);
      const destination = path.join(to, entry.name);
      if (entry.isDirectory()) ExtensionDirectorySwap.copyTree(source, destination);
      else if (entry.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(source), destination);
      else fs.copyFileSync(source, destination);
    }
  }
}
