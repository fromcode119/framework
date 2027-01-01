/** A file on its way into a `FileList`, or one that did not arrive. */
export interface IFileListUpload {
  id: string;
  name: string;
  size: number;
  /** 0–100, or null while it is not known. */
  percent: number | null;
  error?: string;
}
