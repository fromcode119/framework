/** One file of a `FileList`. */
export interface IFileListItem {
  id: string;
  /** What the file is called for the people who get it. */
  name: string;
  /** The quiet line under the name, piece by piece; an unknown piece is left out. The last ones are never cut. */
  facts?: Array<string | undefined>;
  /** An address somewhere else rather than a stored file. */
  link?: boolean;
  /** What is wrong with this file, in words; stands in place of the facts. */
  error?: string;
}
