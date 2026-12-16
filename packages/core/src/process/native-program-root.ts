import os from 'os';
import path from 'path';

/**
 * Where an app's translated native programs are kept: a directory of its own user, `fromcode-native-<uid>`, under the
 * temp directory. The storefront translates into it and the native front reads from it, so both name it here.
 */
export class NativeProgramRoot {
  static path(uid: number = process.getuid?.() ?? 0): string {
    return path.join(os.tmpdir(), `fromcode-native-${uid}`);
  }
}
