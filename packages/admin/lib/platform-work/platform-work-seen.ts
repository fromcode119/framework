import { Platform } from '@fromcode119/react-class-components';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';

/**
 * Up to which update this browser has been told how it ended. An update that starts by itself may begin
 * and end while the console is closed or out of sight; the next look at it then still says what changed.
 */
export class PlatformWorkSeen {
  private static readonly PREFIX = 'fc_platform_seen:';

  /** `at` is the server's own time of the update, so the two clocks are never compared. */
  static remember(kind: PlatformWorkKind, at: string | undefined): void {
    if (at && at > (PlatformWorkSeen.last(kind) ?? '')) PlatformWorkSeen.write(kind, at);
  }

  /** True once per update. A browser that opens the console for the first time is told of none. */
  static isNews(kind: PlatformWorkKind, at: string): boolean {
    const last = PlatformWorkSeen.last(kind);
    if (last === null) PlatformWorkSeen.write(kind, at);
    if (last === null || at <= last) return false;
    PlatformWorkSeen.write(kind, at);
    // Where storage is refused nothing is remembered, and the same update would be told again and again.
    return PlatformWorkSeen.last(kind) === at;
  }

  private static last(kind: PlatformWorkKind): string | null {
    if (!Platform.isBrowser) return null;
    try {
      return window.localStorage.getItem(PlatformWorkSeen.PREFIX + kind.value);
    } catch {
      return null;
    }
  }

  private static write(kind: PlatformWorkKind, at: string): void {
    try {
      window.localStorage.setItem(PlatformWorkSeen.PREFIX + kind.value, at);
    } catch {
      // A private window: the update is still shown while it runs.
    }
  }
}
