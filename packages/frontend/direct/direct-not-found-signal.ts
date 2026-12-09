/** Thrown by `notFound()`; the router turns it into the 404 answer. */
export class DirectNotFoundSignal extends Error {
  constructor() {
    super('not found');
  }
}
