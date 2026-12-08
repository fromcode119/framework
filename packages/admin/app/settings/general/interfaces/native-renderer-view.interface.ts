/**
 * What `GET …/admin/native-renderer` answers: the storefront's own record of this site's pages and the native
 * renderer (lyite.js), kept in its memory since `processStartedAt`; or `error` when it could not be asked.
 */
export interface NativeRendererView {
  error?: string;
  processStartedAt?: string;
  site?: {
    mode: string;
    available: boolean;
    signature: string;
    since: string;
    lastPageAt: string;
    problems: string[] | null;
    translationFailure: string | null;
    served: { native: number; node: number };
    checks: { identical: number; different: number; notRendered: number; failed: number };
    lastDifferent: { path: string; where: string; at: string } | null;
  } | null;
}
