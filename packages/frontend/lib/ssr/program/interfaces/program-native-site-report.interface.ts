import { IProgramNativeChecks } from '@/lib/ssr/program/interfaces/program-native-checks.interface';
import { IProgramNativeDifference } from '@/lib/ssr/program/interfaces/program-native-difference.interface';

/**
 * What this frontend process found when it drew one site's pages: the renderer the site asked for, whether
 * this deployment has the native renderer, what its program could not translate, and what came of it.
 */
export interface IProgramNativeSiteReport {
  /** The site's `ssr_renderer` as of its last page. */
  mode: string;
  /** Whether this deployment shipped the native renderer, its translator and its prelude. */
  available: boolean;
  /** The generation (theme and plugin versions) of its last page. */
  signature: string;
  /** When the counts below began: the first page of this generation the process drew. */
  since: string;
  lastPageAt: string;
  /** What lyite.js cannot run in that generation's program; null until it has been translated. */
  problems: string[] | null;
  /** Why that program could not be translated at all, when it could not. */
  translationFailure: string | null;
  /** In native mode, the pages the native renderer drew and the pages Node drew instead. */
  served: { native: number; node: number };
  checks: IProgramNativeChecks;
  lastDifferent: IProgramNativeDifference | null;
}
