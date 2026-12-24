import { Platform } from '@fromcode119/react-class-components';
import { IPlatformWork } from '@/lib/platform-work/interfaces/platform-work.interface';
import { IPlatformWorkNotice } from '@/lib/platform-work/interfaces/platform-work-notice.interface';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';

/**
 * The platform's work in progress, held by the console and not by the page that started it.
 *
 * An update runs on the server for minutes. Its progress used to live in the page whose button was
 * pressed, so leaving that page left nothing to see. The site's pages and the platform's are also
 * separate documents, so memory alone is not enough: each piece of work is kept in the browser's
 * storage until it ends, and the next document picks it up from there.
 */
export class PlatformWorkTracker {
  private static readonly PREFIX = 'fc_platform_work:';
  /** Longer than any update takes; an entry older than this was left behind by a closed browser. */
  private static readonly EXPIRES_MS = 30 * 60 * 1000;

  private static readonly works = new Map<string, IPlatformWork>();
  private static notices: IPlatformWorkNotice[] = [];
  private static readonly listeners = new Set<(finished: boolean) => void>();

  static begin(work: { id: string; kind: PlatformWorkKind; targets?: Record<string, string>; message?: string }): IPlatformWork {
    const entry: IPlatformWork = { targets: {}, message: '', percent: null, operation: null, startedAt: Date.now(), ...work };
    PlatformWorkTracker.keep(entry);
    PlatformWorkTracker.changed(false);
    return entry;
  }

  static report(id: string, patch: Partial<Pick<IPlatformWork, 'message' | 'percent' | 'operation'>>): void {
    const work = PlatformWorkTracker.works.get(id);
    if (!work) return;
    PlatformWorkTracker.keep({ ...work, ...patch });
    PlatformWorkTracker.changed(false);
  }

  /** Puts the card of running work away, on this page and the next ones; the work itself goes on. */
  static close(id: string): void {
    const work = PlatformWorkTracker.works.get(id);
    if (!work) return;
    PlatformWorkTracker.keep({ ...work, closed: true });
    PlatformWorkTracker.changed(false);
  }

  /** The work ended; `notices` say how, for work no page is left to speak for. */
  static finish(id: string, notices: IPlatformWorkNotice[] = []): void {
    if (!PlatformWorkTracker.works.delete(id)) return;
    PlatformWorkTracker.storage()?.removeItem(PlatformWorkTracker.PREFIX + id);
    PlatformWorkTracker.notices = [...PlatformWorkTracker.notices, ...notices];
    PlatformWorkTracker.changed(true);
  }

  /** How work ended that this console did not see running. */
  static tell(notices: IPlatformWorkNotice[]): void {
    PlatformWorkTracker.notices = [...PlatformWorkTracker.notices, ...notices];
    PlatformWorkTracker.changed(true);
  }

  static find(id: string): IPlatformWork | undefined {
    return PlatformWorkTracker.works.get(id);
  }

  static running(): IPlatformWork[] {
    return [...PlatformWorkTracker.works.values()];
  }

  static isRunning(kind: PlatformWorkKind): boolean {
    return PlatformWorkTracker.running().some((work) => work.kind === kind);
  }

  static ended(): IPlatformWorkNotice[] {
    return PlatformWorkTracker.notices;
  }

  static dismiss(notice: IPlatformWorkNotice): void {
    PlatformWorkTracker.notices = PlatformWorkTracker.notices.filter((entry) => entry !== notice);
    PlatformWorkTracker.changed(false);
  }

  /** Told of every change; `finished` when a piece of work just ended. */
  static subscribe(listener: (finished: boolean) => void): () => void {
    PlatformWorkTracker.listeners.add(listener);
    return () => { PlatformWorkTracker.listeners.delete(listener); };
  }

  /** The work an earlier document left running, now this one's to follow. */
  static adopt(): IPlatformWork[] {
    const storage = PlatformWorkTracker.storage();
    if (!storage) return [];
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index) || '').filter((key) => key.startsWith(PlatformWorkTracker.PREFIX));
    const adopted = keys.flatMap((key) => {
      const work = PlatformWorkTracker.read(storage.getItem(key));
      if (!work) storage.removeItem(key);
      return work && !PlatformWorkTracker.works.has(work.id) ? [work] : [];
    });
    adopted.forEach((work) => PlatformWorkTracker.works.set(work.id, work));
    if (adopted.length) PlatformWorkTracker.changed(false);
    return adopted;
  }

  private static read(raw: string | null): IPlatformWork | null {
    try {
      const stored = JSON.parse(raw || 'null');
      const kind = PlatformWorkKind.resolve(stored?.kind);
      if (!stored?.id || !kind || Date.now() - Number(stored.startedAt) > PlatformWorkTracker.EXPIRES_MS) return null;
      return { ...stored, kind };
    } catch {
      return null;
    }
  }

  private static keep(next: IPlatformWork): void {
    // Closed in another tab: this one's next report must not bring the card back.
    const closed = next.closed || PlatformWorkTracker.read(PlatformWorkTracker.storage()?.getItem(PlatformWorkTracker.PREFIX + next.id) ?? null)?.closed;
    const work: IPlatformWork = closed ? { ...next, closed } : next;
    PlatformWorkTracker.works.set(work.id, work);
    try {
      PlatformWorkTracker.storage()?.setItem(PlatformWorkTracker.PREFIX + work.id, JSON.stringify({ ...work, kind: work.kind.value }));
    } catch {
      // Storage is full: the work is still followed for as long as this document is open.
    }
  }

  /** Null where the browser refuses storage (a private window). */
  private static storage(): Storage | null {
    if (!Platform.isBrowser) return null;
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  private static changed(finished: boolean): void {
    [...PlatformWorkTracker.listeners].forEach((listener) => listener(finished));
  }
}
