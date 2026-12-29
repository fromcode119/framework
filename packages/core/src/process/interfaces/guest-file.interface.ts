/**
 * Something a guest is given to read, put into its own `{hostDir}` before it starts: a copy of what is at `from`
 * (a file or a directory tree), or `text`, in which `{hostDir}` and `{socketDir}` are filled in.
 */
export interface IGuestFile {
  /** Its name in `{hostDir}`: a plain name, never a path. */
  name: string;
  from?: string;
  text?: string;
  /** For a directory: the only entries of it that are copied. Absent: all of them. */
  only?: string[];
}
