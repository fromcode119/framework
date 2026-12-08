/** One requested scope as the consent page states it for the signed-in person. */
export interface IOAuthScopeReach {
  scope: string;
  /** The extension a namespace scope opens; '' for one tool or the platform's own namespace. */
  extension: string;
  whole: boolean;
  /** Actions in the scope this person's account may use — what the key will actually be able to do. */
  usable: number;
  /** Actions in the scope altogether. */
  total: number;
}
