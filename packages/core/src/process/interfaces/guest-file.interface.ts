/**
 * Something a guest is given to read, put into its own `{hostDir}` before it starts: a copy of what is at `from`
 * (a file or a directory tree), `text`, in which `{hostDir}` and `{socketDir}` are filled in, or a link to `linkTo`.
 */
export interface IGuestFile {
  /** Its name in `{hostDir}`: a plain name, never a path. */
  name: string;
  from?: string;
  text?: string;
  /** A place of the platform's own that every guest may read, reached under this name and not copied. */
  linkTo?: string;
  /** For a directory: the only entries of it that are copied. Absent: all of them. */
  only?: string[];
}
