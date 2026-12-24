/** The record a proposed change is about. */
export interface IAssistantChangeTarget {
  collectionSlug: string;
  id: string | number;
  /** Its page in the console. */
  path: string;
}
