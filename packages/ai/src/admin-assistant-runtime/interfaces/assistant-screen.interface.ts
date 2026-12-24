/** What an answer is about, as the person can look at it: a record, a list of them, or a screen of the console. */
export interface IAssistantScreen {
  /** Its page in the console, below the console's base path. */
  path: string;
  collectionSlug?: string;
  /** Without one it is the whole list. */
  id?: string | number;
}
