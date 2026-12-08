/** How the native renderer's pages compared with Node's, counted per site since the frontend started. */
export interface IProgramNativeChecks {
  identical: number;
  different: number;
  /** The native renderer drew no page (its program not ready, or the render failed). */
  notRendered: number;
  failed: number;
}
