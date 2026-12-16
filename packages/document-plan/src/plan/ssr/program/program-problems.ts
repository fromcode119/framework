import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * What the native renderer's translator could not translate in one generation's program: constructs it
 * cannot run and built-ins it does not have, each as the translator words it, with the file and line.
 *
 * A program with any of them is not served in place of Node's page: a part it cannot run either fails the
 * render or, for a built-in, could draw a page that differs from Node's without anyone noticing. The list is
 * written beside the program, so a program reused after a restart still says what it lacks.
 */
export class ProgramProblems {
  static readonly FILE = 'problems.json';
  /** By program directory; a directory belongs to one generation's token, so its list never changes. */
  private static readonly known = new Map<string, string[]>();

  /**
   * The translator's list from what it printed. Each list it prints is a line ending in a colon followed by
   * its entries, indented: `3 part(s) could not be translated:` and the parts under it. Its first line, the
   * summary, ends in a duration, so it is never taken for a heading.
   */
  static parse(output: string): string[] {
    const problems: string[] = [];
    let inList = false;
    for (const line of output.split('\n')) {
      if (inList && /^\s+\S/.test(line)) {
        problems.push(line.trim());
        continue;
      }
      inList = /:\s*$/.test(line) && !/^\s/.test(line);
    }
    return problems;
  }

  static write(dir: string, problems: string[]): void {
    writeFileSync(path.join(dir, ProgramProblems.FILE), JSON.stringify(problems));
  }

  /** The list for the program in `dir`, or null when that program has not been translated with one. */
  static read(dir: string): string[] | null {
    const cached = ProgramProblems.known.get(dir);
    if (cached) return cached;
    const file = path.join(dir, ProgramProblems.FILE);
    if (!existsSync(file)) return null;
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
      if (!Array.isArray(parsed)) return null;
      const problems = parsed.map(String);
      ProgramProblems.known.set(dir, problems);
      return problems;
    } catch {
      return null;
    }
  }
}
