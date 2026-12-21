/** One file of the next copy: taken over from the copy before it (a hard link) or copied anew. */
export interface INightlyBackupFilePlan {
  /** Path inside the copy's `files/` folder. */
  readonly relative: string;
  readonly source: string;
  readonly size: number;
  readonly mtimeMs: number;
  readonly mode: number;
  /** The file as planned: a copy is made only from a handle that is still this file. */
  readonly dev: number;
  readonly ino: number;
  /** The real path of the folder being copied: a file whose real path leaves it is never copied. */
  readonly root: string;
  /** The same file in the previous copy, when it is unchanged and can be linked instead of copied. */
  readonly linkFrom: string | null;
  readonly symlink: string | null;
  /** A folder: made in the copy even when empty, so a restore brings back the folders that existed. */
  readonly directory: boolean;
}
