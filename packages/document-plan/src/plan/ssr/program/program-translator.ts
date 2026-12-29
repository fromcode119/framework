import path from 'node:path';
import { GuestOutputCollector, GuestProcessLaunchers, IGuestFile } from '@fromcode119/core/process';
import { ThemeRenderIdentities } from '../host/theme-render-identities';
import { ThemeRenderLimits } from '../host/theme-render-limits';
import { TemplateRenderHost } from '../template/template-render-host';
import { IProgramTranslated } from '../../../interfaces/program-translated.interface';

/**
 * Runs the translator over one generation's bundles in a process of its own, as a user of its own.
 *
 * What it reads was written by whoever made the theme, so it is held as the process that will draw the theme is: an
 * empty environment, no network, a bound on memory and disk, nothing to write but its own directory. The app then
 * takes the program out of that directory (`GuestOutputCollector`) and believes nothing else in it.
 */
export class ProgramTranslator {
  static readonly PROGRAM = 'program.json';
  /** What it writes into, below its own directory: that one the app may pass through but not list. */
  static readonly OUT = 'out';
  private static readonly TIMEOUT_MS = 120_000;
  private static readonly POLL_MS = 20;
  private static readonly MAX_FILES = 20_000;
  private static readonly PRINTED_BYTES = 1024 * 1024;
  /** Written last, with the translator's exit code: everything else is there once this is. */
  private static readonly FINISHED = 'finished';
  /**
   * `$1` the directory it writes into, `$2` the translator, `$3` the build, `$4` the memory limit, `$5` the prelude.
   *
   * The translator writes the prelude's place relative to the program, and the program is run from elsewhere, so the
   * link is made absolute before the index (`image`) is written for it. Without an index the program still runs: it is
   * then made in memory, so a failure there is no failure of the translation. The process then waits to be stopped,
   * since its directory goes with it.
   */
  private static readonly SCRIPT = [
    'umask 022',
    'mkdir "$1" && cd "$1" || exit 1',
    '"$2" build "$3" --allow-problems --max-memory "$4" > printed 2> said',
    'code=$?',
    'if [ "$code" = 0 ] && [ -f program.json ]; then',
    '  sed -i "0,/\\"link\\":\\"[^\\"]*\\"/s||\\"link\\":\\"$5\\"|" program.json && "$2" image program.json > /dev/null 2> unindexed && rm -f unindexed',
    'fi',
    'echo "$code" > finishing && mv finishing finished',
    'exec sleep 600',
  ].join('\n');

  /** Translates `files` (with `build.json`) and leaves the program in `into`. A `code` of null: it did not finish. */
  static async run(args: { id: string; identity: string; frontendDir: string; prelude: string; files: IGuestFile[]; limitMb: number; into: string }): Promise<IProgramTranslated> {
    const uid = ThemeRenderIdentities.uidFor(args.identity);
    try {
      const guest = await GuestProcessLaunchers.current().launchNative({
        id: args.id,
        executable: '/bin/sh',
        args: ['-c', ProgramTranslator.SCRIPT, 'translate', `{socketDir}/${ProgramTranslator.OUT}`, path.join(args.frontendDir, TemplateRenderHost.PROGRAM), '{hostDir}/build.json', String(args.limitMb), args.prelude],
        files: args.files,
        cwd: args.frontendDir,
        identity: { uid, gid: uid },
        writableDirs: [],
        resourceLimits: ThemeRenderLimits.forTranslator(args.limitMb),
      });
      const out = path.join(guest.socketDir, ProgramTranslator.OUT);
      let stopped = '';
      const exited = new Promise<void>((resolve) => guest.onExit((code, signal, reason) => {
        stopped = reason || `stopped (${signal ?? code})`;
        resolve();
      }));
      try {
        const deadline = Date.now() + ProgramTranslator.TIMEOUT_MS;
        let finished = '';
        while (!finished && !stopped && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, ProgramTranslator.POLL_MS));
          finished = GuestOutputCollector.readText(out, ProgramTranslator.FINISHED, 16).trim();
        }
        if (!finished) return { code: null, printed: '', said: stopped || `did not finish in ${ProgramTranslator.TIMEOUT_MS / 1000} s`, unindexed: '' };
        const text = (name: string) => GuestOutputCollector.readText(out, name, ProgramTranslator.PRINTED_BYTES);
        const result = { code: Number(finished), printed: text('printed'), said: text('said'), unindexed: text('unindexed') };
        if (result.code === 0) {
          new GuestOutputCollector({ maxBytes: ThemeRenderLimits.PROGRAM_DISK_MB * 1024 * 1024, maxFiles: ProgramTranslator.MAX_FILES })
            .collect(out, ProgramTranslator.isProgramFile, args.into);
        }
        return result;
      } finally {
        guest.kill('SIGKILL');
        // Its user is given to another process only once this one is gone.
        await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
      }
    } catch (error) {
      return { code: null, printed: '', said: error instanceof Error ? error.message : String(error), unindexed: '' };
    } finally {
      ThemeRenderIdentities.release(args.identity);
    }
  }

  /** The program, what is written beside it under its name, and its data. */
  static isProgramFile(name: string): boolean {
    return name === ProgramTranslator.PROGRAM || name.startsWith(`${ProgramTranslator.PROGRAM}.`) || name === 'program.data';
  }
}
