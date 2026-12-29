import fs from 'fs';

/**
 * The threads of a process as `/proc` shows them. A program may end its first thread and go on in another: the process
 * then reads as ended and as using no memory, while all of it is still there.
 */
export class GuestProcessThreads {
  /** The status of each thread; empty once the process is gone. */
  static statusesOf(pid: number): string[] {
    let threads: string[];
    try { threads = fs.readdirSync(`/proc/${pid}/task`); } catch { return []; }
    return threads.flatMap((thread) => {
      try { return [fs.readFileSync(`/proc/${pid}/task/${thread}/status`, 'utf8')]; } catch { return []; }
    });
  }

  /** Resident memory in KB: the threads share it, and one that ended shows none. */
  static residentKb(pid: number, status: string): number {
    const shown = (text: string) => Number(/^VmRSS:\s+(\d+)\s+kB/m.exec(text)?.[1] ?? 0);
    return shown(status) || Math.max(0, ...GuestProcessThreads.statusesOf(pid).map(shown));
  }
}
