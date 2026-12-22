/**
 * The name of a stored file, as `upload` returns it: no folder, no encoding. The storage driver also
 * accepts it written as `/uploads/<name>`, so whoever asks "whose is this file?" must ask for every
 * spelling a row may carry, and act on the one bare name.
 */
export class StoredMediaName {
  /** The bare name, or '' for anything that is not one. */
  static of(input: unknown): string {
    const name = String(input ?? '').trim().replace(/^\/+/, '').replace(/^uploads\//, '');
    return /[/\\%]/.test(name) || name === '..' ? '' : name;
  }

  static spellings(name: string): string[] {
    return [name, `/${name}`, `uploads/${name}`, `/uploads/${name}`];
  }
}
