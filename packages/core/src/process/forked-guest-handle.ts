import { ChildProcess } from 'child_process';
import { LineSplitter } from '@core/process/line-splitter';
import { IGuestProcessHandle } from '@core/process/interfaces/guest-process-handle.interface';
import { GuestOutputStream } from '@core/process/enums/guest-output-stream.enum';

/** A guest that is our own child: same user, `kill` is a syscall away. */
export class ForkedGuestHandle implements IGuestProcessHandle {
  readonly launcher = null;
  readonly socketMode = 0o600;

  /** `stoppedFor`: why the launcher stopped it, when it did (a resource limit), for the exit to carry. */
  constructor(protected readonly child: ChildProcess, readonly socketDir: string, private readonly stoppedFor: () => string | null = () => null) {}

  /** Host and guest are one user here, and one directory serves both. */
  get filesDir(): string {
    return this.socketDir;
  }

  get pid(): number | null {
    return this.child.pid ?? null;
  }

  kill(signal: NodeJS.Signals = 'SIGKILL'): void {
    this.child.kill(signal);
  }

  onExit(listener: (code: number | null, signal: string | null, reason?: string | null) => void): void {
    this.child.on('exit', (code, signal) => listener(code, signal, this.stoppedFor()));
  }

  onOutput(listener: (stream: GuestOutputStream, line: string) => void): void {
    const out = new LineSplitter((line) => listener(GuestOutputStream.STDOUT, line));
    const err = new LineSplitter((line) => listener(GuestOutputStream.STDERR, line));
    this.child.stdout?.on('data', (chunk: Buffer) => out.push(chunk));
    this.child.stderr?.on('data', (chunk: Buffer) => err.push(chunk));
    this.child.on('exit', () => { out.flush(); err.flush(); });
  }
}
