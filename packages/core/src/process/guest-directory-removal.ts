import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Deletes what a stopped guest left on disk. The guest chose how many files there are and how deep they lie, and the
 * spawner serves every site, so nothing is deleted in it: the directory is moved aside, which takes no time and frees
 * its name, and a process of its own (`rm`, which neither recurses nor follows links) deletes it.
 */
export class GuestDirectoryRemoval {
  /** No guest id starts with a dot, so nothing else has such a name. */
  private static readonly ASIDE = '.gone-';

  static remove(runtimeDir: string, id: string): void {
    const aside = path.join(runtimeDir, `${GuestDirectoryRemoval.ASIDE}${randomUUID()}`);
    try {
      fs.renameSync(path.join(runtimeDir, id), aside);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') process.stderr.write(`[spawner] ${id}: its directory was not removed: ${(error as Error).message}\n`);
      return;
    }
    GuestDirectoryRemoval.delete(aside);
  }

  /** Deletes what an earlier spawner had moved aside and not finished. */
  static sweep(runtimeDir: string): void {
    if (!fs.existsSync(runtimeDir)) return;
    for (const name of fs.readdirSync(runtimeDir)) {
      if (name.startsWith(GuestDirectoryRemoval.ASIDE)) GuestDirectoryRemoval.delete(path.join(runtimeDir, name));
    }
  }

  private static delete(dir: string): void {
    const child = spawn('/bin/rm', ['-rf', '--', dir], { env: {}, stdio: 'ignore' });
    child.on('error', (error) => process.stderr.write(`[spawner] ${dir} was not removed: ${error.message}\n`));
    child.on('exit', (code) => { if (code) process.stderr.write(`[spawner] ${dir} was not removed (rm exit ${code})\n`); });
  }
}
