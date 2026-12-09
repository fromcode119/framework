/** Thrown by `redirect()` and `permanentRedirect()`; the router turns it into the response. */
export class DirectRedirectSignal extends Error {
  constructor(readonly target: string, readonly status: number) {
    super(`redirect ${status} ${target}`);
  }
}

/** Thrown by `notFound()`; the router turns it into the 404 answer. */
export class DirectNotFoundSignal extends Error {
  constructor() {
    super('not found');
  }
}
