/** One part of a render request the native renderer keeps by name: where it goes, its name, and its JSON. */
export interface IProgramKeptPart {
  key: string;
  name: string;
  text: string;
}
