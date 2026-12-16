/** What `stack up` was asked for, once the defaults are filled in. */
export interface IStackRequest {
  readonly name: string;
  readonly framework: string;
  /** The checkout a release was read from; set when the stack runs a release as published. */
  readonly checkout?: string;
  readonly plugins: readonly string[];
  /** Theme worktrees to mount, built in place before the stack starts. */
  readonly themes?: readonly string[];
  /**
   * Run the storefront as production does: the build baked into the image (or the worktree's own `.next`) under
   * the app launcher, which keeps root for the one fork that is the privileged spawner and drops the app to
   * `node`. Without it the storefront runs `next dev` as root with no spawner, so no theme or native guest
   * ever runs as its own user and a fault in how they are spawned cannot show.
   */
  readonly builtStorefront?: boolean;
  /**
   * Which server answers the built storefront (`FRONTEND_SERVER`): `next`, `direct`, or `front` (the native front).
   * Only with `builtStorefront`; unset leaves the image's own choice.
   */
  readonly frontendServer?: string;
  readonly version: string;
  readonly port: number;
}
