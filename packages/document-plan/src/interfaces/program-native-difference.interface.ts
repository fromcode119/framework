/** The last page whose native render differed from Node's: where it is and where in the page it differed. */
export interface IProgramNativeDifference {
  path: string;
  where: string;
  at: string;
}
