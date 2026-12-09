/** Thrown by `redirect()` and `permanentRedirect()`; the router turns it into the response. */
export class DirectRedirectSignal extends Error {
  constructor(readonly target: string, readonly status: number) {
    super(`redirect ${status} ${target}`);
  }
}
