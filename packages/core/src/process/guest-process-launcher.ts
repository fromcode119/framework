import fs from 'fs';
import path from 'path';
import { IGuestFile } from '@core/process/interfaces/guest-file.interface';
import { IGuestProcess } from '@core/process/interfaces/guest-process.interface';
import { IGuestProcessSpec } from '@core/process/interfaces/guest-process-spec.interface';
import { IGuestProcessHandle } from '@core/process/interfaces/guest-process-handle.interface';
import { INativeGuestSpec } from '@core/process/interfaces/native-guest-spec.interface';

/**
 * Starts guest processes — isolated plugins, theme render hosts — for whoever hosts them.
 *
 * Two implementations, chosen per process by `GuestProcessLaunchers.current()`: with a privileged
 * spawner (the app started as root, forked the spawner, and dropped to its own user) guests run as
 * their own unprivileged users; without one they are forked directly and share the app's user. The
 * hosts above do not know which they got beyond `isolatesIdentity`, which the admin reports.
 */
export abstract class GuestProcessLauncher {
  /** True when guests really run as the identity the spec names — a different OS user from the app. */
  abstract readonly isolatesIdentity: boolean;

  abstract launch(spec: IGuestProcessSpec): Promise<IGuestProcess>;

  /** Starts a native program as a guest; it answers on a socket of its own in `socketDir`. */
  abstract launchNative(spec: INativeGuestSpec): Promise<IGuestProcessHandle>;

  /** `{socketDir}` and `{hostDir}` in a native guest's arguments, filled in. */
  static nativeArgsFor(spec: INativeGuestSpec, socketDir: string, hostDir: string): string[] {
    return spec.args.map((arg) => GuestProcessLauncher.fill(arg, socketDir, hostDir));
  }

  /**
   * A directory this process owns and no one else can enter, made or found at `dir`. One that is already there is
   * accepted only when it is a real directory (not a link), belongs to this user and is exactly 0700: whatever else
   * could have been planted there would receive the files written into it.
   */
  static ownDirectory(dir: string): string {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const stat = fs.lstatSync(dir);
    const uid = process.getuid?.();
    if (!stat.isDirectory() || stat.isSymbolicLink() || (uid !== undefined && stat.uid !== uid) || (stat.mode & 0o777) !== 0o700) {
      throw new Error(`refusing ${dir}: it is not a directory of this user with mode 0700 (a link, another user's, or open to others)`);
    }
    return dir;
  }

  /**
   * Puts a guest's files into its directory, readable by whoever may enter it (the directory is what limits that).
   * Nothing is written, or read, through a link.
   */
  static installFiles(spec: { id: string; files?: IGuestFile[] }, hostDir: string, socketDir: string): void {
    for (const file of spec.files ?? []) {
      if (path.basename(file.name) !== file.name || file.name === '..' || file.name === '.') throw new Error(`guest "${spec.id}": file name "${file.name}" is not a plain name`);
      const target = path.join(hostDir, file.name);
      // Whatever was there, a planted link included, is removed first; nothing below is followed through a link.
      fs.rmSync(target, { force: true, recursive: true });
      if (file.text !== undefined) {
        GuestProcessLauncher.writeNew(target, GuestProcessLauncher.fill(file.text, socketDir, hostDir));
      } else if (file.linkTo) {
        fs.symlinkSync(file.linkTo, target);
      } else if (!file.from) {
        throw new Error(`guest "${spec.id}": file "${file.name}" has no source, text or link`);
      } else if (fs.lstatSync(file.from).isDirectory()) {
        GuestProcessLauncher.copyTree(file.from, target, file.only);
      } else {
        GuestProcessLauncher.writeNew(target, fs.readFileSync(file.from));
      }
    }
  }

  private static fill(text: string, socketDir: string, hostDir: string): string {
    return text.split('{socketDir}').join(socketDir).split('{hostDir}').join(hostDir);
  }

  private static writeNew(target: string, content: string | Buffer): void {
    const fd = fs.openSync(target, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o644);
    try {
      fs.writeFileSync(fd, content);
      fs.fchmodSync(fd, 0o644);
    } finally {
      fs.closeSync(fd);
    }
  }

  /** A directory tree copied with fresh files: directories 0755, files 0644, nothing followed through a link. */
  private static copyTree(from: string, to: string, only?: string[]): void {
    fs.mkdirSync(to, { mode: 0o755 });
    fs.chmodSync(to, 0o755);
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      if (only && !only.includes(entry.name)) continue;
      const source = path.join(from, entry.name);
      const target = path.join(to, entry.name);
      if (entry.isDirectory()) GuestProcessLauncher.copyTree(source, target);
      else if (entry.isFile()) GuestProcessLauncher.writeNew(target, fs.readFileSync(source));
    }
  }
}
