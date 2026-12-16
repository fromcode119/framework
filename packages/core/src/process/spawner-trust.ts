import path from 'path';
import { ProjectPaths } from '@core/config/paths';
import { IGuestIdentity } from '@core/process/interfaces/guest-identity.interface';

/**
 * What the privileged spawner accepts from the app that gives it orders. The spawner is root and the app is not:
 * an order that names a user, a directory to own or a directory to start in is a request from a less privileged
 * process, so each is checked against what this spawner was configured with, not against what the order says.
 *
 * - a guest's user is one of the guest range the image declares (the egress rule covers the same range), its group
 *   is its own, and neither is root's or the app's;
 * - a directory the spawner makes or owns is strictly below a root it was configured with, spelled without `..`
 *   or `.` (it is then opened component by component without following links);
 * - a program starts in a root it was configured with or a directory below one.
 */
export class SpawnerTrust {
  /** The guest range: plugins from PLUGIN_UID_BASE, themes from THEME_UID, up to the egress rule's end. */
  static readonly GUEST_UID_MIN = 20000;
  static readonly GUEST_UID_MAX = 21999;

  constructor(
    readonly dataRoots: string[],
    readonly cwdRoots: string[],
  ) {}

  /** What a spawner is configured with: the project's plugin data directories, and programs starting inside the project or the runtime dir. One source for the Node spawner and the Rust server's. */
  static configured(runtimeDir: string): SpawnerTrust {
    return new SpawnerTrust([ProjectPaths.getPluginDataRoot()], [ProjectPaths.getProjectRoot(), runtimeDir]);
  }

  /** The user and group a guest may run as. */
  identity(identity: IGuestIdentity, appUid: number, appGid: number): void {
    const { uid, gid } = identity ?? ({} as IGuestIdentity);
    for (const [label, value] of [['uid', uid], ['gid', gid]] as const) {
      if (!Number.isSafeInteger(value) || value < SpawnerTrust.GUEST_UID_MIN || value > SpawnerTrust.GUEST_UID_MAX) {
        throw new Error(`spawner: refusing guest ${label} ${String(value)}: outside the guest range ${SpawnerTrust.GUEST_UID_MIN}-${SpawnerTrust.GUEST_UID_MAX}`);
      }
    }
    if (uid !== gid) throw new Error(`spawner: refusing guest ${uid}:${gid}: a guest's group is its own user's number`);
    if (uid === appUid || gid === appGid) throw new Error('spawner: refusing a guest that would run as the app');
  }

  /** The app's own ids, as it reports them: never root, never a guest. */
  app(appUid: number, appGid: number): void {
    for (const value of [appUid, appGid]) {
      if (!Number.isSafeInteger(value) || value <= 0 || (value >= SpawnerTrust.GUEST_UID_MIN && value <= SpawnerTrust.GUEST_UID_MAX)) {
        throw new Error(`spawner: refusing app id ${String(value)}: it must not be root or a guest`);
      }
    }
  }

  /** A directory the spawner may make and give to a guest. */
  writableDir(dir: string): string {
    return SpawnerTrust.below(dir, this.dataRoots, 'a writable directory');
  }

  /** The directory a program may start in. */
  cwd(dir: string | undefined): string | undefined {
    return dir === undefined ? undefined : SpawnerTrust.below(dir, this.cwdRoots, 'a working directory', true);
  }

  private static below(dir: string, roots: string[], what: string, rootItself = false): string {
    if (!path.isAbsolute(dir) || dir.includes('\0')) throw new Error(`spawner: refusing ${what} ${JSON.stringify(dir)}: not an absolute path`);
    const clean = dir.length > 1 && dir.endsWith('/') ? dir.slice(0, -1) : dir;
    if (path.normalize(clean) !== clean) throw new Error(`spawner: refusing ${what} ${dir}: it is not spelled plainly (no "..", ".", or doubled separators)`);
    const inside = roots.some((root) => (rootItself && clean === root) || (clean.startsWith(root.endsWith('/') ? root : `${root}/`) && clean.length > root.length));
    if (!inside) throw new Error(`spawner: refusing ${what} ${dir}: outside what this spawner is configured to touch`);
    return clean;
  }
}
