/** One of the folders a nightly copy takes, as it was copied. */
export interface INightlyBackupFolder {
  /** Its name inside the copy (`files/<key>`): data, plugins, themes, appearance, uploads, private. */
  readonly key: string;
  readonly files: number;
  readonly bytes: number;
}
