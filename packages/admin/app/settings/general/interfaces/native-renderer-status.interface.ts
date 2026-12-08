import { NativeRendererLine } from '@/app/settings/general/interfaces/native-renderer-line.interface';

/** The native renderer status as the card prints it: the verdict, what lyite.js cannot run, and the comparisons. */
export interface NativeRendererStatus {
  verdict: NativeRendererLine;
  problems: string[];
  /** How many more problems there are than `problems` shows. */
  moreProblems: number;
  details: NativeRendererLine[];
}
