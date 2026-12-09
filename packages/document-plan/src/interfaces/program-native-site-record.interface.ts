import { ThemeSsrGeneration } from '../plan/ssr/theme-ssr-generation';
import { IProgramNativeChecks } from './program-native-checks.interface';
import { IProgramNativeDifference } from './program-native-difference.interface';

/** One site's record in `ProgramNativeReport`, as its renders leave it. Counted for its current generation. */
export interface IProgramNativeSiteRecord {
  mode: string;
  available: boolean;
  generation: ThemeSsrGeneration;
  /** When the current generation's counts began: the first page of it this process drew. */
  since: number;
  lastPageAt: number;
  served: { native: number; node: number };
  checks: IProgramNativeChecks;
  lastDifferent: IProgramNativeDifference | null;
}
